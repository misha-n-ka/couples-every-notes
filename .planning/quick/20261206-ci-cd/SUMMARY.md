---
status: incomplete
date: 2026-12-08
local_workflow_ready: true
github_execution_verified: false
branch_protection_verified: false
---

# GitHub Actions: локальная конфигурация готова

По поручению пользователя добавлен `.github/workflows/ci.yml` из согласованного плана. Workflow запускается на каждый PR, push в `main` и вручную. Сначала checks: lint, route typegen, typecheck, unit/security tests и audit. По последующему уточнению пользователя схема изменена на `checks → build → e2e-matrix guest/flows → ci-gate`: браузерные тесты получают результат Docker-сборки по image/artifact ID. [Реализация и проверка production-e2e](../20261208-production-e2e/SUMMARY.md). Отчёты e2e загружаются раздельно на 7 дней также при отказе теста.

## Готовые actions

Refs проверены 2026-12-08 через `git ls-remote` официальных репозиториев и `action.yml` по полному SHA. Все используемые inputs сверены с metadata; actions работают на Node 24.

| Action | Tag | Commit |
| --- | --- | --- |
| `actions/checkout` | v7 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-node` | v7 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` |
| `pnpm/action-setup` | v6 | `73e46992e05b19abd31f2f3c20e0e7370d762115` |
| `actions/upload-artifact` | v7 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |

Node.js CI закреплён на линии 24; pnpm — 12.21.0 в workflow и поле packageManager. При загрузке указанной версии pnpm добавил служебный YAML-документ packageManagerDependencies в lockfile с integrity платформенных пакетов самого менеджера. Зависимости приложения не обновлялись; подготовленные security overrides сохранены.

## Выполненные проверки

Таблица ниже сохраняет результаты первоначального добавления CI. Последующая production-сборка, 7 браузерных тестов и 46 unit/regression-тестов описаны в связанном отчёте production-e2e.

| Проверка | Результат |
| --- | --- |
| actionlint 1.7.12, `-shellcheck=` | Exit 0; официальный prebuilt binary загружен во временный каталог, SHA256 проверен |
| YAML parser и metadata выбранных actions | Inputs/refs проверены |
| `pnpm lint` | Exit 0 |
| `pnpm exec next typegen` | Exit 0, без полной сборки |
| `pnpm typecheck` | Exit 0 |
| `pnpm test` | 42/42, exit 0 |
| `pnpm audit` | Exit 0, No known vulnerabilities found |
| Реальный shell ci-gate из YAML | 64 комбинации success/failure/cancelled/skipped: exit 0 только для success/success/success, остальные 63 отклонены |
| `pnpm install --frozen-lockfile --lockfile-only --ignore-scripts` | Exit 0, согласованность manifest/lockfile подтверждена без установки/сборки зависимостей приложения |
| Prettier workflow/package.json, `git diff --check` | Успешно |
| Независимое ревью реализации | Actionable findings нет |

Локальные команды checks выполнялись на Node 26.13.0; среда GitHub на Node 24 ещё не проверена. ShellCheck отдельно не установлен; gate проверен запуском Bash, структура workflow — actionlint. E2E и production Docker build в этой задаче не повторялись. Production-сборка без отдельного разрешения не запускалась.

## Что осталось для закрытия пункта 5

1. По отдельному поручению пользователя создать commit и отправить PR, включающий подготовленные изменения пунктов 2/4 и workflow. Без этих незакоммиченных файлов GitHub не получит весь рабочий контур.
2. Получить первый зелёный CI на GitHub; проверить оба e2e-набора, Docker build и отчёты.
3. Включить ruleset для `main` с обязательным PR и check `ci-gate` от GitHub Actions, актуальностью ветки и без bypass. Другие целевые ветки интеграции защитить аналогично.
4. На тестовом PR проверить запрет merge при временно сломанном unit/e2e-тесте, затем восстановить тесты и получить зелёный новый коммит.

Пока эти шаги не выполнены, весь пункт 5 не помечается завершённым. Workflow сам не создаёт ruleset. GitHub, staging, commit, push, деплой и параметры Timeweb не менялись. Документация запуска обновлена в `docs/development.md`; план и состояние GSD сохранены. Предыдущие изменения пользователя не отменялись.
