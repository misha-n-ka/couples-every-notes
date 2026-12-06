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

Начальные тесты в `tests/e2e/sign-in.spec.ts` проверяют экран гостя, сообщения о незавершённом входе и истёкшей сессии, а также повторную попытку после ошибки запроса. Сервер получает синтетические настройки из `playwright.config.ts`; PostgreSQL, Docker и настоящий аккаунт Яндекса для этих тестов не нужны. Запрос входа в тесте ошибки подменяется через `page.route`. Реальный обмен OAuth-кода и работа с заметками этими тестами не проверяются.

Полезные команды:

```bash
pnpm test:e2e:ui                # Интерактивный интерфейс: выбор тестов и просмотр шагов
pnpm test:e2e --headed          # Запуск с видимым окном Chromium
pnpm test:e2e --grep 'сбоя'     # Только тест повторной попытки
pnpm test:e2e:report            # HTML-отчёт последнего запуска
```

Конфигурация сохраняет trace и снимок экрана при ошибке. Отчёты `playwright-report/` и результаты `test-results/` исключены из Git. После обновления Playwright повторите установку Chromium. В Linux CI для установки системных зависимостей браузера используйте `pnpm exec playwright install --with-deps chromium`.

В тесте `page.goto("/")` открывает главную страницу относительно `baseURL` из конфигурации, `getByRole` находит элемент по его роли и доступному имени, а `await expect(...).toBeVisible()` ждёт появления элемента. Новые браузерные сценарии добавляйте в `tests/e2e/*.spec.ts`; TypeScript проверяет их вместе с проектом через `pnpm typecheck`.

## Как связаны запись, профиль и сессия

Внешний ключ PostgreSQL `note.author_profile_id` требует существующий `profile.id`. Смена email в таблице `user` оставляет UUID профиля и связь с заметками прежними. `app/api/notes/route.ts` подтверждает сессию по cookie перед запросом к PostgreSQL и возвращает браузеру только поля личной заметки. `app/private-notes.tsx` — клиентский компонент React, который отправляет форму и управляет её состоянием. Доступ к базе и реквизиты остаются в серверных модулях Next.js.

## Компоненты интерфейса

Для добавления компонента shadcn/ui используйте CLI из корня проекта:

```bash
pnpm dlx shadcn@latest add button
```

Компоненты размещаются в `components/ui`, а импортируются через алиас `@/components/ui/...`. Перед добавлением новых компонентов проверьте, что они входят в согласованный набор прототипа.
