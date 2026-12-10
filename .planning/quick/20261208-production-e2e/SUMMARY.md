---
status: complete
date: 2026-12-09
started: 2026-12-08
github_execution_verified: false
---

# E2E проверяет production-образ после сборки

Реализовано согласованное изменение: `checks → build → e2e (guest / flows) → ci-gate`. `build` собирает один production-образ, сохраняет его tar в artifact и передаёт image/artifact ID через outputs. Оба e2e-job скачивают конкретный artifact, выполняют `docker load`, сверяют image ID и запускают именно этот образ. Повторной сборки или запуска dev-сервера в e2e нет.

## Изменения

- `.github/workflows/ci.yml`: `e2e.needs: build`, передача образа через upload/download artifact, сверка image ID, прежний fail-closed `ci-gate`. Новый готовый action `actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333` (v8) закреплён по SHA; ref и inputs сверены с официальным репозиторием.
- `scripts/e2e/production.mjs`: строгий локальный sha256 ID, отдельная сеть и PostgreSQL, миграции/production `next start` из образа без bind mounts исходников. Приложение публикуется только на loopback, DB-порт для fixtures случайный. Проверка готовности PostgreSQL использует TCP и имя тестовой БД. Очистка ограничена собственными UUID-именами.
- `scripts/e2e/settings.mjs`: общие синтетические origin и auth secret для контейнера и fixtures. `tests/e2e/environment.ts` реэкспортирует их, сохраняя guard адреса одноразовой БД.
- `playwright.config.ts`: production-режим полностью отключает `webServer`; локальные dev-команды сохранены.
- `package.json`: команда `test:e2e:production` принимает guest/flows и параметры Playwright.
- `scripts/production-e2e-runner.test.ts`: четыре regression-теста с fake Docker — недопустимый/отсутствующий ID, отсутствие локального образа, отказ старта БД и приложения, проверка scoped cleanup и отсутствия fallback на dev.
- Обновлены инструкция разработки и актуальный план CI. Сам код приложения, Dockerfile, auth и deployment validator не менялись; новые зависимости приложения не добавлялись.

## Проверки

Собран свежий образ из текущего приложения:

```text
sha256:129aa674486eccc7b7d1c0de22de70e33d40a6db5dfdb03acfc0ff09daed9933
```

Архитектура Linux arm64, runtime Node.js 24.23.0. Docker-сборка прошла компиляцию Next.js, TypeScript, генерацию страниц и runtime install. Загрузка npm/pnpm была медленной, но завершилась успешно; Dockerfile для обхода задержки не менялся.

| Команда / проверка | Результат |
| --- | --- |
| `docker build --tag couples-dashboard:production-e2e .` | Exit 0, свежий image ID указан выше |
| `PLAYWRIGHT_IMAGE=<ID> pnpm test:e2e:production guest --fail-on-flaky-tests` | 4/4, exit 0 |
| `PLAYWRIGHT_IMAGE=<ID> pnpm test:e2e:production flows --fail-on-flaky-tests` | 3/3, exit 0, настоящие Chromium/Next.js/PostgreSQL |
| `docker save --output <temporary>/image.tar <ID>` → `docker load --input <temporary>/image.tar` | Оба exit 0; повторный inspect подтвердил тот же ID. Архив 415584256 байт удалён вместе со своим временным каталогом |
| `docker ps --all --filter name=couples-e2e-`, `docker network ls --filter name=couples-e2e-` | Exit 0, оба вывода пустые |
| `pnpm test` | 46/46, включая четыре новых regression-теста |
| `node --experimental-strip-types --test scripts/production-e2e-runner.test.ts` после уточнения TCP readiness | 4/4, exit 0; fake Docker |
| `pnpm lint`, `pnpm typecheck`, targeted Prettier, `node --check` runner | Passed |
| actionlint 1.7.12 (`-shellcheck=`), YAML/metadata contract передачи образа | Passed |
| Независимое статическое ревью | Actionable findings нет |
| Итоговый diff, форматирование и локальные ссылки отчётов | Проверены перед завершением |

До возобновления сессии прошли свежая сборка, оба набора e2e и общий suite. После возобновления повторены только незавершённые проверки save/load и очистки: образ и браузерные тесты заново не собирались/не запускались. Основной агент просмотрел три итоговых production screenshot; в `test-results/.last-run.json` статус passed. Последний HTML-отчёт и traces находятся в игнорируемых Git каталогах `playwright-report/` и `test-results/`, заменяются следующим прогоном.

## Границы результата

- Для loopback HTTP runner заменяет штатный CMD на миграции и production `next start`. Публичный HTTPS preflight `check-env` этим прогоном не проверяется и не ослабляется. Реальный внешний Яндекс OAuth и облачная инфраструктура остаются вне проверки.
- Локальный образ Linux arm64; GitHub runner ubuntu-24.04 будет собирать и проверять свой Linux amd64-образ. Передача через GitHub artifact проверена конфигурацией/metadata, локальная save/load-передача — реально. Новый workflow на GitHub ещё не запускался.
- Artifact образа хранится один день. После истечения срока для повторного e2e потребуется повторить build или весь workflow. Ошибка отсутствующего artifact блокирует gate, а не включает dev fallback.
- Staging, commit, push, merge, деплой и настройки защиты GitHub в этой задаче не менялись. Для проверки новой схемы на GitHub нужен отдельный commit/push. Следующие пункты чек-листа автоматически не запускались.
