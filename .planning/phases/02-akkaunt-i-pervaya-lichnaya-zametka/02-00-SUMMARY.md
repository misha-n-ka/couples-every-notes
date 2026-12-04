---
phase: 02-akkaunt-i-pervaya-lichnaya-zametka
plan: "00"
subsystem: infra
tags: [node, pnpm, postgresql, mailpit, drizzle, better-auth]
requires: []
provides:
  - Раздельные PostgreSQL и Mailpit для разработки и интеграции
  - Guard локальных реквизитов и первая миграция шести таблиц
affects: ["02-01", "02-02", "02-03"]
commits: 0
plan_head_before: 70312c0801f7baec25a5fbbbdc9b985f9effc25c
plan_head_after: 70312c0801f7baec25a5fbbbdc9b985f9effc25c
actuals:
  tokens: 23178
  tasks: 2
  commits: 0
tech-stack:
  added: [better-auth@1.7.28, "@better-auth/drizzle-adapter@1.7.28", drizzle-orm@0.45.4, pg@8.23.1, nodemailer@10.6.1, drizzle-kit@0.31.11, "@types/pg@8.23.1"]
  patterns: [Compose test profile, Node parseEnv, SQL constraints]
key-files:
  created: [compose.yaml, scripts/phase2/run.mjs, drizzle.config.ts, lib/server/schema.ts, drizzle/0000_accounts_and_private_notes.sql, drizzle/meta/0000_snapshot.json, drizzle/meta/_journal.json]
  modified: [README.md, package.json, pnpm-lock.yaml, pnpm-workspace.yaml]
key-decisions:
  - Штатные optional binaries esbuild используются с выключенным postinstall для трёх точных версий.
  - SQL-схема называет колонки в snake_case, экспорт TypeScript сохраняет поля Better Auth в camelCase.
requirements-completed: [ACC-04, NOTE-06, MIG-01]
duration: 9min
completed: 2026-11-28
status: complete
---

# Фаза 2, план 00. Локальная среда и начальная миграция

На Node.js 24.22.3 и pnpm 12.21.0 обе локальные среды запущены с раздельными сетями, томами PostgreSQL, ролями и Mailpit. В чистой тестовой базе установлена начальная схема с независимым UUID профиля и ограничениями приватной заметки.

## Изменения

- Docker Desktop 4.88.1, Engine 29.7.2 и Compose 5.4.0 запустили `postgres:17.12-bookworm` и `axllent/mailpit:v1.34.0`. Контейнеры обеих сред остались запущены. Базы доступны по `127.0.0.1:5432` и `127.0.0.1:55432`, SMTP — по портам 1025 и 11025, веб-интерфейсы Mailpit — по 8025 и 18025.
- Локальные `.env.local` и `.env.phase2-test` созданы в игнорируемых путях с режимом `0600` и раздельными случайными реквизитами. Guard проверяет адрес, БД, роль и пароль, отклоняет параметры DSN и передаёт выбранные значения дочернему процессу. В тестовом режиме установлены `NODE_ENV=test` и пустые SMTP-реквизиты.
- Типизированная схема содержит таблицы `user`, `account`, `session`, `verification`, `profile` и `note`. Привязку к Better Auth хранит уникальный FK `profile.auth_user_id`. Ссылка заметки указывает на UUID профиля, а комбинация профиля и ключа операции уникальна. [Штатная схема Better Auth 1.7.28](https://github.com/better-auth/better-auth/blob/v1.7.28/packages/core/src/db/get-tables.ts)

## Проверка поставки

- Зафиксированы Better Auth и Drizzle adapter 1.7.28, Drizzle ORM 0.45.4, Kit 0.31.11, pg и его типы 8.23.1, Nodemailer 10.6.1. В lockfile остались Next 16.4.5, React и React DOM 19.3.1 и TypeScript 5.9.3. Диапазоны Node и используемых peer-зависимостей сверены по точным манифестам. [Better Auth](https://registry.npmjs.org/better-auth/1.7.28), [Drizzle adapter](https://registry.npmjs.org/@better-auth%2fdrizzle-adapter/1.7.28), [Drizzle ORM](https://registry.npmjs.org/drizzle-orm/0.45.4), [Nodemailer](https://registry.npmjs.org/nodemailer/10.6.1)
- SHA-512 скачанных архивов и подписи реестра подтверждены для всех семи прямых пакетов. Опубликованные publish и SLSA attestations для Better Auth, адаптера, Drizzle ORM и Kit, Nodemailer проверены через Sigstore, включая совпадение SHA-512 с архивами. Исходные коммиты Better Auth `c70565a` и Nodemailer `37695fe` совпали с подписанными релизами. У pg и его типов проверены подписи npm и integrity. У всех 123 новых записей lockfile значение integrity совпало с метаданными npm. [Ключи npm](https://registry.npmjs.org/-/npm/v1/keys), [Better Auth 1.7.28](https://github.com/better-auth/better-auth/releases/tag/v1.7.28), [Nodemailer 10.6.1](https://github.com/nodemailer/nodemailer/releases/tag/v10.6.1), [релизы Drizzle](https://github.com/drizzle-team/drizzle-orm/releases)
- `pnpm audit --json` в изолированной копии итогового lockfile вернул один moderate advisory для `esbuild@0.18.20` из dev-цепочки Kit. Затронутый режим `esbuild serve` отсутствует в командах генерации и применения миграций. У проверенных прямых зависимостей advisories в отчёте отсутствуют. У транзитивных esbuild и fsevents найдены lifecycle-скрипты. pnpm потребовал явное решение для трёх esbuild, после точечных `allowBuilds: false` frozen-установка, генерация и миграции прошли с платформенными бинарниками. [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99), [обсуждение транзитивных зависимостей Kit](https://github.com/drizzle-team/drizzle-orm/issues/5481), [allowBuilds](https://pnpm.io/settings#allowbuilds)

## Выполненные проверки

| Команда | Результат |
| --- | --- |
| `node scripts/phase2/run.mjs self-test` и `node scripts/phase2/run.mjs check` | Прошли. Отдельный запуск с унаследованными фикстурными переменными подтвердил замену DSN, очистку SMTP-реквизитов и отбрасывание `PGHOST`. Dev-режим передал `NODE_ENV=development`. |
| `docker compose --env-file .env.local config --quiet` и `docker compose --env-file .env.phase2-test --profile test config --quiet` | Обе конфигурации прошли. |
| `docker compose --env-file .env.local up -d --wait db mail` и `docker compose --env-file .env.phase2-test --profile test up -d --wait db-test mail-test` | Четыре контейнера healthy. `GET /api/v1/messages` ответил на обоих портах Mailpit. SQL подтвердил раздельные роли и пустую тестовую схему перед первым прогоном. |
| `pnpm install --frozen-lockfile --registry https://registry.npmjs.org` | Прошла после явного запрета трёх esbuild postinstall. |
| `pnpm exec drizzle-kit generate --name accounts_and_private_notes` и `pnpm exec drizzle-kit check` | Сгенерированы SQL и метаданные, Kit подтвердил корректность журнала. |
| `pnpm phase2:env pnpm exec drizzle-kit migrate` | Начальный и повторный запуски прошли. Дополнительный повтор дал идентичный `pg_dump --schema-only` и сохранил одну строку в журнале. |
| SQL-проверка через `pg.Client` внутри guard | Шесть таблиц. PostgreSQL отклонил повторный профиль, отсутствующий auth FK, повтор операции у того же автора, чужую видимость и отсутствующий FK профиля. Одинаковый ключ у двух профилей и `NULL` в ссылке допустимы. Тестовые записи откачены. |
| `pnpm test` и `node --experimental-strip-types --test scripts/*.test.ts` | 5 из 5 на Node 24. |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false`, целевой ESLint и Prettier, `git diff --check` | Прошли. |

## Передача следующему плану

В 02-01 нужно добавить `scripts/phase2/flow.integration.ts` и запустить тестовый Next командой из README на свободном порту 3100. Код регистрации, доставки писем и API заметок проверяется в зависимых планах. Dev-миграция остаётся командой из README. Staging, коммиты, внешние сервисы и release build не запускались. Для чтения исходников после отказа в доступе к кешу ast-index использованы прямое чтение и `rg`.

## Self-Check: PASSED

Семь новых файлов и четыре изменения задачи присутствуют. Рабочая ветка сохранила исходный HEAD, согласно ограничениям пользователя.
