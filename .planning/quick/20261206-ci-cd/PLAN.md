---
status: in_progress
date: 2026-12-06
scope: acceptance-checklist-item-5
production_branch: main
implementation_started: true
workflow_added: 2026-12-08
github_execution_verified: false
branch_protection_verified: false
---

# План пункта 5: GitHub Actions и блокировка merge

Независимое ревью плана ролью `reviewer` не выявило существенных пробелов. Это проверка проекта настройки, а не результат запуска GitHub Actions.

Пользователь поручил составить план и пошаговую инструкцию, затем 2026-12-08 поручил добавить actions. Production-ветка **`main`** подтверждена пользователем; сведения о ветке деплоя исправлены на `main`. Текущий checkout `develop` не меняется. Workflow подготовлен локально; запуск на GitHub и защита ветки ещё не проверены. Результаты реализации: [SUMMARY.md](SUMMARY.md).

## 1. Целевая схема

Один `.github/workflows/ci.yml`, четыре логических job. Уточнение пользователя от 2026-12-08: после checks сначала собирается Docker-образ, затем оба e2e-прогона проверяют именно этот результат сборки. Образ передаётся между jobs как artifact с проверкой image ID. [План уточнения и результаты](../20261208-production-e2e/PLAN.md).

```text
PR в любую ветку / push в main / ручной запуск
                       ↓
                     checks
                       ↓
                     build
                       ↓
                 image artifact
                       ↓
          ┌────────────┴────────────┐
     e2e: guest                e2e: flows
          └────────────┬────────────┘
                   ci-gate
                       ↓
             разрешён merge в main
                       ↓
          Timeweb: автодеплой из main
```

Jobs — отдельные машины исполнения, actions — готовые шаги внутри них, workflow — YAML с полной схемой запуска.

| Job | Проверки | Зависимость / лимит |
| --- | --- | --- |
| `checks` | ESLint → генерация route types → TypeScript → unit/security/regression тесты → полный аудит зависимостей | Первая; 15 минут |
| `e2e` с matrix `guest`, `flows` | Гостевые 4 теста и 3 ключевых сценария Chromium/production Next.js/PostgreSQL | После `build`, каждый набор на своей VM с тем же image ID; 20 минут |
| `build` | Production-образ из существующего Dockerfile, tar artifact и image/artifact ID в outputs | После `checks`, до e2e; 30 минут |
| `ci-gate` | Проверка результатов `checks`, всей e2e-matrix и `build` | Всегда после предыдущих jobs; 2 минуты |

Количество тестов — текущий baseline, не жёсткая проверка количества в CI. Следующие тесты должны автоматически попадать в соответствующий набор.

## 2. Какие actions использовать

Версии сверены с официальными README 2026-12-06. В итоговом workflow закрепить выбранные релизы полными commit SHA; указанные major нужны для выбора версии, не заменяют SHA pinning.

| Action | Проверенная линия | Назначение |
| --- | --- | --- |
| [actions/checkout](https://github.com/actions/checkout) | v7 | Получить код; `persist-credentials: false` |
| [actions/setup-node](https://github.com/actions/setup-node) | v7 | Установить Node.js 24, совпадающий с Dockerfile |
| [pnpm/action-setup](https://github.com/pnpm/action-setup) | v6 | Установить pnpm 12.21.0 и кешировать pnpm store |
| [actions/upload-artifact](https://github.com/actions/upload-artifact) | v7 | Сохранить HTML-отчёт, traces и screenshots каждого e2e-набора |
| [actions/download-artifact](https://github.com/actions/download-artifact) | v8 | Получить образ текущего build по artifact ID |

Runner: стандартная VM `ubuntu-24.04`. Docker в ней уже есть; отдельный self-hosted runner или `services.postgres` не нужны: существующий flow-runner сам создаёт и удаляет отдельную PostgreSQL.

В Node jobs порядок общий: checkout → setup-node (`node-version: '24'`, `package-manager-cache: false`) → pnpm setup (`version: '12.21.0'`, `run_install: false`, `cache: true`, `cache_dependency_path: pnpm-lock.yaml`) → `pnpm install --frozen-lockfile`. Используется один кеш pnpm store, не кешируются `node_modules`, `.next`, БД и браузерные сессии. Build job использует только checkout и Dockerfile.

## 3. Подготовить репозиторий

1. Проверить, что подготовленные изменения пунктов 2 и 4 попадут в PR: security overrides/lockfile, runner, fixtures и новые e2e-тесты сейчас есть только в рабочем дереве. Commit и push — по отдельному поручению пользователя.
2. Убедиться, что доступны GitHub Actions и администраторские настройки ветки. Для публичного репозитория branch protection доступна на Free; для приватного нужен поддерживающий её тариф, например Pro для личного репозитория. Видимость/тариф удалённого репозитория в этой сессии не проверены.
3. При внедрении добавить в package.json `"packageManager": "pnpm@12.21.0"`; сохранить Node 24 и ту же версию pnpm в CI и Dockerfile.
4. Создать workflow с `pull_request` для всех PR, `push` только в `main`, `workflow_dispatch` для ручного запуска. Не ставить path filters, из-за которых обязательный check может не появиться.
5. Установить `permissions: contents: read`, `CI: 'true'`, `NEXT_TELEMETRY_DISABLED: '1'`. Workflow выполняет PR-код через обычный `pull_request`; production secrets для этих проверок не нужны.
6. Настроить concurrency по workflow и номеру PR/ветке с `cancel-in-progress: true`, чтобы новый коммит отменял предыдущий запуск той же проверки.

Фрагмент верхнего уровня будущего workflow:

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true

env:
  CI: "true"
  NEXT_TELEMETRY_DISABLED: "1"
```

## 4. Настроить прогоны

### checks

После установки зависимостей выполнить отдельными шагами:

```bash
pnpm lint
pnpm exec next typegen
pnpm typecheck
pnpm test
pnpm audit
```

`next typegen` необходим на чистом checkout: `next-env.d.ts` и `.next/**/types` игнорируются Git, а локальный typecheck ранее использовал сгенерированные файлы. Команда подтверждена документацией установленного Next.js 16.4.5 и не заменяет production-сборку.

Полный audit проверяет также dev-зависимости, исправленные в пункте 2. Ненулевой код, включая недоступность registry, блокирует check; исключения вводятся только после отдельного разбора, без `continue-on-error`.

Глобальный Prettier check пока не включать в обязательный job: раньше зафиксировано старое форматирование существующего `app/private-notes.tsx`. Введение этого gate потребует отдельного согласованного форматирования, которое не относится к текущей настройке CI.

### e2e

Использовать `strategy.matrix.suite: [guest, flows]`, `fail-fast: false` и `needs: build`. Скачать tar по `needs.build.outputs.artifact_id`, выполнить `docker load`, сверить image ID с `needs.build.outputs.image_id`. После обычной установки пакетов:

```bash
pnpm exec playwright install --with-deps chromium
```

Затем в зависимости от matrix:

```bash
# guest
pnpm test:e2e:production guest --fail-on-flaky-tests

# flows — на другой VM
pnpm test:e2e:production flows --fail-on-flaky-tests
```

Production-runner создаёт одноразовые сеть/БД/app, применяет миграции из образа и запускает production `next start`; Playwright не поднимает dev-сервер. Контейнеры и сеть удаляются после тестов. Из-за loopback HTTP runner обходит только публичный deployment-env preflight командой старта; сам валидатор и production-код не меняются. API заметок реальные, успешный внешний Yandex OAuth не является частью этого набора. Рабочие env/DB не копируются в CI. Исторический `pnpm test:phase2` не запускать: он описывает прежнюю авторизацию по паролю.

В текущем Playwright config для CI уже установлены один worker, две повторные попытки и запрет `test.only`. Проверенный установленным CLI флаг `--fail-on-flaky-tests` оставляет retries для диагностики, но не разрешает merge тесту, прошедшему только с повторной попытки.

Артефакты загружать через `actions/upload-artifact` даже при падении теста, например с `if: ${{ !cancelled() }}`. Пути: `playwright-report/` и `test-results/`. Имена: `e2e-${{ matrix.suite }}-${{ github.run_attempt }}`, срок хранения 7 дней. Разные VM исключают конфликт общего порта 3200, кеша и перезапись гостевого отчёта flow-прогоном.

### build

На отдельной VM после `checks`, перед e2e, собрать существующий Dockerfile:

```bash
docker build --tag couples-dashboard:ci .
```

Dockerfile сам задаёт build-time заглушки, собирает Next.js и отделяет runtime без devDependencies. Production-ключи и база для этого не нужны. Сохранить образ через `docker save`, загрузить tar через upload-artifact с хранением 1 день, передать image ID и artifact ID через outputs. Публикация в registry не требуется. Пользователь отдельно разрешил локальную production-сборку для проверки этого уточнения.

## 5. Сделать обязательный ci-gate

Имя job/check — **`ci-gate`**, уникальное среди workflows. Успех допускается только при `success` всех трёх зависимостей. Состояния failure, cancelled и skipped не должны превращаться в зелёный gate.

```yaml
ci-gate:
  name: ci-gate
  runs-on: ubuntu-24.04
  timeout-minutes: 2
  needs: [checks, e2e, build]
  if: ${{ always() }}
  steps:
    - name: Require every job to succeed
      env:
        CHECKS_RESULT: ${{ needs.checks.result }}
        E2E_RESULT: ${{ needs.e2e.result }}
        BUILD_RESULT: ${{ needs.build.result }}
      run: |
        test "$CHECKS_RESULT" = success
        test "$E2E_RESULT" = success
        test "$BUILD_RESULT" = success
```

`always()` здесь нужно: обычный dependent job после отказа предшественника будет skipped, а skipped check может считаться допустимым при merge. Gate не должен иметь `continue-on-error` или условие запуска только при успешных предыдущих jobs.

## 6. Включить защиту main в GitHub

1. Подготовить PR с workflow и получить первый зелёный `ci-gate`, чтобы check появился в GitHub.
2. Открыть **Settings → Rules → Rulesets → New ruleset → New branch ruleset**. Название: `protect-main`.
3. Target branches: `main`. Enforcement status: **Active**. Bypass list оставить пустым, включая администратора/ботов.
4. Включить **Require a pull request before merging**. Для одиночной работы required approvals оставить 0; появление локального review-agent само по себе не создаёт approving review в GitHub.
5. Включить **Require status checks to pass**, выбрать ровно `ci-gate`, источником указать GitHub Actions. Включить проверку актуальности ветки относительно `main` перед merge.
6. Включить **Block force pushes** и **Restrict deletions**. Проверить, что активное правило действительно применяется к `main` и прямой push не позволяет обойти PR.

Если `develop` или другие ветки используются как целевые ветки для PR, включить их в тот же ruleset: красный CI должен блокировать merge во все используемые ветки интеграции. При обычной работе в feature-ветке проверка запускается по PR, а защита применяется к её целевой ветке.

Это настройка GitHub, которую файл workflow самостоятельно не включает. Без активной защиты красный CI только сообщает об ошибке, но не доказывает запрет merge.

## 7. Связать с Timeweb

Сохранить существующую схему CD: Git-интеграция Timeweb следит за **`main`** и автоматически собирает Dockerfile после merge. Реквизиты БД и OAuth остаются в runtime-настройках Timeweb; дополнительный deploy-action или токен Timeweb в PR CI не нужен.

Порядок: обязательные PR-проверки → разрешённый merge → новый коммит `main` → Timeweb build/deploy → платформенная проверка `/api/health`.

Граница схемы: автодеплой по Git-коммиту не ожидает повторного push-workflow в `main`. Защита осуществляется до merge. Timeweb также пересобирает образ, а не получает тот же бинарный артефакт из CI. Если понадобится именно deploy после успешного main-workflow или продвижение одного образа по digest, потребуется отдельная схема управляемого деплоя; в минимальный план пункта 5 она не входит.

Публичная доступность, успешность конкретного production-деплоя и мониторинг относятся к пункту 6 приёмки и не объявляются проверенными этим планом.

## 8. Проверить, что блокировка действительно работает

1. Зелёный PR: прошли checks, обе e2e-matrix ветви, build и ci-gate; отдельно доступны два набора отчётов.
2. В том же тестовом PR временно сломать одно утверждение unit-теста. Убедиться, что checks и gate красные, дальнейшие jobs не дают разрешение merge, кнопка merge заблокирована даже для владельца без bypass.
3. Вернуть unit-тест, временно сломать локатор e2e. Убедиться, что упал нужный matrix job, второй завершился, ci-gate красный, доступны trace/screenshot, merge заблокирован.
4. Восстановить тесты. Все checks должны стать зелёными на новом коммите; защита должна учитывать этот коммит, а не старый успешный запуск.
5. Проверить отмену устаревшего запуска новым push в PR и соблюдение запрета прямого push/force-push в main.
6. После отдельного разрешения на merge/публикацию проверить, что Timeweb разворачивает коммит именно `main`. Скриншоты зелёного и заблокированного PR, ссылки на runs и параметры ruleset сохранить как доказательства приёмки.

Тестовые поломки в main не переносить. Пункт 5 считать завершённым после реального зелёного прогона и доказанного запрета merge при красном CI, а не после добавления YAML.

## 9. Порядок внедрения и затрагиваемые файлы

1. Согласовать этот план.
2. Реализовать `.github/workflows/ci.yml`, выбрать и проверить SHA используемых actions, включая передачу образа; при необходимости добавить packageManager в package.json. Сохранить все существующие изменения пунктов 2 и 4.
3. Проверить YAML и diff. Локальную production-сборку выполнять только после явного разрешения. Не менять staging/не делать commit/push без отдельного поручения.
4. По разрешению пользователя опубликовать PR, выполнить GitHub-прогоны и включить защиту main с администраторскими правами.
5. Провести негативную приёмку и сохранить SUMMARY/ссылки на доказательства; обновить STATE.md. Следующие фазы GSD автоматически не запускать.

Первоначальный этап планирования завершён без запуска CI. По поручению от 2026-12-08 workflow добавлен, затем коммит `f19ba63` отправлен в `develop`; пользователь подтвердил запуск GitHub CI. Следующим поручением согласован production-e2e и отдельно разрешена локальная Docker-сборка. Правила GitHub и деплой агентом не менялись; внешние шаги приёмки остаются открытыми.

## Официальные источники

- [GitHub: управление workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax), [выражения и статусы](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions).
- [GitHub: protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), [создание ruleset](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).
- [GitHub: пропуск workflows и pending checks](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs), [закрепление actions и минимальные права](https://docs.github.com/en/actions/reference/security/secure-use).
- [Образ Ubuntu 24.04 с Docker](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md), [Playwright в CI](https://playwright.dev/docs/ci-intro).
- [Timeweb: Dockerfile и автодеплой выбранной ветки](https://timeweb.cloud/docs/apps/deploying-with-dockerfile).
- Локальная документация Next.js: `node_modules/next/dist/docs/01-app/03-api-reference/06-cli/next.md`, раздел `next typegen`.
