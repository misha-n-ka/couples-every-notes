# Разработка

## Локальная база и почта

Используйте Node.js 24 LTS и pnpm 12.21.0. Production-образ проверен с Node.js 24.23.0. Для PostgreSQL и Mailpit нужен запущенный Docker. Разработка и интеграционные проверки используют отдельные сервисы и тома базы. Все опубликованные порты доступны через `127.0.0.1`.

| Переменная | `.env.local` | `.env.phase2-test` |
| --- | --- | --- |
| `PG_DEV_PASSWORD` | Случайный пароль разработки | — |
| `PG_TEST_PASSWORD` | — | Другой случайный пароль |
| `DATABASE_URL` | `postgresql://couples_dev:<пароль>@127.0.0.1:5432/couples_dev` | `postgresql://couples_test:<пароль>@127.0.0.1:55432/couples_test` |
| `BETTER_AUTH_URL` | `http://127.0.0.1:3000` | `http://127.0.0.1:3100` |
| `BETTER_AUTH_SECRET` | Авторизационный секрет разработки | Авторизационный секрет тестовой среды |
| `YANDEX_CLIENT_ID` | ClientID приложения Яндекса | ClientID отдельного тестового приложения |
| `YANDEX_CLIENT_SECRET` | Секрет приложения Яндекса | Секрет тестового приложения |
| `SMTP_HOST` | `127.0.0.1` | `127.0.0.1` |
| `SMTP_PORT` | `1025` | `11025` |
| `SMTP_FROM` | `dashboard@example.invalid` | `dashboard@example.invalid` |
| `SMTP_MODE` | `mailpit` | `mailpit` |
| `MAILPIT_URL` | `http://127.0.0.1:8025` | `http://127.0.0.1:18025` |
| `PAIR_OWNER_EMAIL` | Адрес подтверждённого аккаунта владельца пары, если нужны приглашения | Синтетический адрес владельца для проверки пары |

Создайте оба env-файла в корне. Они игнорируются Git. Подставьте пароль выбранной среды в `DATABASE_URL`. Используйте синтетические данные и адреса для тестов. SMTP и Mailpit нужны только для приглашений в пару. Для локального входа достаточно базы и настроенного приложения Яндекса.

После задания `PAIR_OWNER_EMAIL` перезапустите Next.js. Владелец может открыть «Заметки → Общее» и пригласить партнёра. Письмо придёт в Mailpit, а ссылку примет подтверждённый аккаунт с указанным адресом.

Локальная разработка:

```bash
pnpm install --frozen-lockfile
docker info
docker compose version
docker compose --env-file .env.local up -d --wait db mail
node scripts/phase2/run.mjs dev pnpm exec drizzle-kit migrate
node scripts/phase2/run.mjs dev pnpm dev --hostname 127.0.0.1 --port 3000
```

Изолированная среда интеграции:

```bash
node scripts/phase2/run.mjs self-test
node scripts/phase2/run.mjs check
docker compose --env-file .env.phase2-test --profile test up -d --wait db-test mail-test
pnpm phase2:env pnpm exec drizzle-kit migrate
pnpm phase2:env pnpm exec drizzle-kit migrate
pnpm phase2:env pnpm dev --hostname 127.0.0.1 --port 3100
```

`up -d --wait` ждёт готовности сервисов. `migrate` применяет миграции из `drizzle/`, повтор подтверждает, что уже применённая версия пропускается. При изменении схемы сначала сгенерируйте новую миграцию командой `pnpm exec drizzle-kit generate --name <имя_изменения>` и проверьте SQL.

Для локальной разработки откройте `http://127.0.0.1:3000` и нажмите «Войти через Яндекс». Для тестового сервера на порту 3100 зарегистрируйте отдельный Redirect URI в кабинете Яндекса. Подробнее — [настройка Yandex OAuth](deployment.md#настройка-yandex-oauth).

```bash
pnpm test
pnpm typecheck
pnpm lint app/account-panel.tsx 'app/api/auth/[...path]/route.ts' lib/server/auth.ts
```

`pnpm test` проверяет валидацию заметок, обработчик OAuth, настройки deployment-окружения и healthcheck. В тестах обработчика подменён Better Auth, поэтому реальный обмен кода и проверку OAuth state нужно дополнительно пройти с Яндексом. `scripts/phase2/flow.integration.ts` сохраняет исторические сценарии входа по паролю фазы 2. Команда `pnpm test:phase2` больше не является проверкой актуальной авторизации.

Отдельная проверка `scripts/publication.integration.ts` использует настоящую PostgreSQL, меняет её содержимое и требует **новую одноразовую локальную** БД `couples_deploy_test`. Перед запуском задайте `PUBLICATION_TEST_DATABASE_URL` только для этой базы, затем выполните `node --experimental-strip-types scripts/publication.integration.ts`. Не используйте production-реквизиты; скрипт отклоняет внешний адрес, другое имя БД и непустую базу.

## Браузерные тесты: Playwright

[Playwright Test](https://playwright.dev/docs/intro) проверяет приложение в настоящем браузере. Обычные тесты `pnpm test` остаются отдельными: они проверяют серверную логику, а `pnpm test:e2e` — поведение интерфейса.

После установки зависимостей один раз скачайте Chromium:

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

Playwright автоматически запускает Next.js на `http://127.0.0.1:3200`, ждёт готовности и останавливает сервер после тестов. Порт должен быть свободен. Кеш тестового сервера находится в `.next/playwright`, поэтому обычный dev-сервер на порту 3000 может работать одновременно. Production-сборка не нужна.

Гостевые тесты в `tests/e2e/sign-in.spec.ts` проверяют экран входа, сообщения о незавершённом входе и истёкшей сессии, а также повторную попытку после ошибки запроса. Сервер получает синтетические настройки из `playwright.config.ts`; PostgreSQL, Docker и настоящий аккаунт Яндекса для этих тестов не нужны. Запрос входа в тесте ошибки подменяется через `page.route`.

Для трёх ключевых сценариев с настоящими API и PostgreSQL запустите Docker и выполните:

```bash
pnpm test:e2e:flows
```

Runner `scripts/e2e/run.mjs` создаёт одноразовый PostgreSQL 17.12 на случайном порту `127.0.0.1`, применяет миграции, запускает Chromium и удаляет свой контейнер после тестов. При первом запуске Docker может загрузить официальный образ PostgreSQL. Рабочая БД и реквизиты auth/SMTP не используются: адрес тестовой БД генерируется runner, а параметры авторизации и почты явно заменяются синтетическими. Не запускайте гостевой и flow-контур одновременно: оба используют порт 3200 и один тестовый кеш Next.js.

`tests/e2e/notes-flows.spec.ts` проверяет создание, просмотр, изменение и подтверждённое удаление личной заметки; видимость секретного события и отказ другому пользователю; выход, отзыв сессии и сохранность данных после новой тестовой сессии. В этих сценариях нет подмены API заметок. Fixture `tests/e2e/fixtures.ts` создаёт тестовые user/account/session и подписывает cookie в формате Better Auth; приложение проверяет её штатным кодом. Это воспроизводимый входной контекст теста, а не проверка внешней страницы Яндекса, выдачи OAuth-кода или реальной учётной записи.

В Playwright fixture готовит отдельного пользователя перед тестом и закрывает соединения после него; runner удаляет все данные вместе с контейнером по завершении прогона. Тип `TestAccount` описывает доступные тесту `page`, `context` и `reauthenticate`; TypeScript проверяет обращения к ним. `test.step` группирует действия и проверки в HTML-отчёте; ожидания ответа API и состояния интерфейса заменяют фиксированные задержки.

Полезные команды:

```bash
pnpm test:e2e:ui                # Интерактивный интерфейс: выбор тестов и просмотр шагов
pnpm test:e2e --headed          # Запуск с видимым окном Chromium
pnpm test:e2e --grep 'сбоя'     # Только тест повторной попытки
pnpm test:e2e:report            # HTML-отчёт последнего запуска
```

Конфигурация сохраняет trace и снимок экрана при ошибке. Отчёты `playwright-report/` и результаты `test-results/` исключены из Git. После обновления Playwright повторите установку Chromium. В Linux CI для установки системных зависимостей браузера используйте `pnpm exec playwright install --with-deps chromium`.

Flow-контур дополнительно сохраняет trace каждого сценария и итоговые screenshots успешных тестов. `pnpm test:e2e:report` открывает последний отчёт; следующий запуск заменяет предыдущие артефакты. Для выбора одного сценария передавайте обычные параметры Playwright, например `pnpm test:e2e:flows --grep 'секретная'`.

В тесте `page.goto("/")` открывает главную страницу относительно `baseURL` из конфигурации, `getByRole` находит элемент по его роли и доступному имени, а `await expect(...).toBeVisible()` ждёт появления элемента. Новые браузерные сценарии добавляйте в `tests/e2e/*.spec.ts`; TypeScript проверяет их вместе с проектом через `pnpm typecheck`.

### E2E собранного production-образа

Для проверки результата сборки сначала создайте образ, затем передайте его неизменяемый image ID runner:

```bash
docker build --tag couples-dashboard:production-e2e .
export PLAYWRIGHT_IMAGE="$(docker image inspect --format '{{.Id}}' couples-dashboard:production-e2e)"
pnpm test:e2e:production guest --fail-on-flaky-tests
pnpm test:e2e:production flows --fail-on-flaky-tests
```

Runner принимает только существующий локальный ID вида `sha256:...`. Он создаёт отдельную Docker-сеть, PostgreSQL и контейнер приложения из указанного образа, ждёт `/api/health`, запускает Playwright и удаляет свои контейнеры/сеть при завершении. БД доступна fixture через случайный loopback-порт; приложение — на `127.0.0.1:3200`. Образ внутри runner не собирается и не скачивается, исходники в приложение не монтируются. Одновременно запускать эти команды или dev-контур на порту 3200 нельзя.

В production-режиме Playwright не запускает `webServer` и `next dev`: запросы идут в production `next start` из образа. Общие тестовые origin и auth secret используются контейнером и fixture, поэтому сессия проверяется реальным Better Auth. Пользовательские сценарии и ограничения внешнего Yandex OAuth остаются прежними.

Для локального HTTP origin runner явно заменяет команду старта контейнера на миграции из образа и `next start`. Штатный `pnpm start` сначала проверяет публичный HTTPS origin, который не подходит loopback-тесту. Сам deployment validator и Dockerfile не меняются. Этот прогон проверяет production bundle и миграции, а не публичный HTTPS/check-env или полный запуск инфраструктуры Timeweb.

## GitHub Actions

Workflow `.github/workflows/ci.yml` запускается на каждый PR, push в `main` и вручную через вкладку Actions. Версии среды — Node.js 24 и pnpm 12.21.0; готовые actions закреплены полными commit SHA.

Сначала `checks` выполняет lint, `next typegen`, typecheck, unit/security-тесты и полный аудит зависимостей. Генерация типов нужна на чистом checkout, где ещё нет `next-env.d.ts` и `.next/**/types`. Затем `build` собирает production-образ и сохраняет его tar как artifact. Только после успешной сборки два независимых e2e-job скачивают этот artifact по ID, загружают образ и проверяют его image ID. Оба набора тестируют один результат сборки, используя разные одноразовые БД. Production-ключи не требуются.

Артефакт `production-image` хранится 1 день. При повторном запуске только упавших jobs используется образ успешного build из того же workflow run; после истечения срока хранения нужно повторить весь workflow, включая build. При новом build artifact заменяется, а новые e2e получают его новый artifact ID.

Для обоих e2e-наборов включён `--fail-on-flaky-tests`: повторные попытки помогают диагностике, но тест, прошедший только с повторной попытки, оставляет CI красным. В GitHub откройте нужный запуск во вкладке Actions; в разделе Artifacts доступны `e2e-guest-<attempt>` и `e2e-flows-<attempt>` с HTML-отчётом, screenshots и traces. Они сохраняются также при падении тестов и хранятся 7 дней.

Итоговый `ci-gate` требует успеха `checks`, `e2e` и `build` на всех событиях. В правилах защиты `main` на GitHub потребуйте PR, успешный `ci-gate` от GitHub Actions и актуальность ветки относительно `main`. Запретите обход правил, force push и удаление ветки. Для других веток интеграции примените те же требования. Опция Require conversation resolution before merging блокирует слияние при незакрытых обсуждениях, но не гарантирует запуск ревью. Workflow не меняет настройки защиты.

Timeweb продолжает автоматически развёртывать `main` после merge. Git-автодеплой не ожидает повторного push-workflow в `main`; обязательные проверки защищают изменение до merge. [План настройки и негативной приёмки CI](../.planning/quick/20261206-ci-cd/PLAN.md).

### Независимое AI-ревью для PR

В [настройках Codex](https://chatgpt.com/settings/code-review) выберите репозиторий и включите Automatic review для всех PR. Для Security Review укажите путь `SECURITY.md` к [модели угроз](../SECURITY.md) и запуск вместе с Code Review. Эти настройки действуют отдельно от GitHub Actions.

Перед слиянием проверьте замечания на вкладке PR в GitHub. Для изменений авторизации, прав доступа, миграций и итоговой приёмки безопасности команда требует независимого ревью. Если после проверки код изменился, запросите повторную проверку комментарием `@codex review` или `@codex security review`. См. [руководство Codex](https://learn.chatgpt.com/docs/third-party/github).

Решение о слиянии принимает владелец. Замечания Codex рекомендательные, и `ci-gate` не проверяет наличие или результат ревью. Локальный отчёт не нужен. [Отчёт PR №11](ai-reviews/pr-11.md) сохранён для истории.

## Как связаны запись, профиль и сессия

Внешний ключ PostgreSQL `note.author_profile_id` требует существующий `profile.id`. Смена email в таблице `user` оставляет UUID профиля и связь с заметками прежними. `app/api/notes/route.ts` подтверждает сессию по cookie перед запросом к PostgreSQL и возвращает браузеру только поля личной заметки. `app/private-notes.tsx` — клиентский компонент React, который отправляет форму и управляет её состоянием. Доступ к базе и реквизиты остаются в серверных модулях Next.js.

## Компоненты интерфейса

Для добавления компонента shadcn/ui используйте CLI из корня проекта:

```bash
pnpm dlx shadcn@latest add button
```

Компоненты размещаются в `components/ui`, а импортируются через алиас `@/components/ui/...`. Перед добавлением новых компонентов проверьте, что они входят в согласованный набор прототипа.
