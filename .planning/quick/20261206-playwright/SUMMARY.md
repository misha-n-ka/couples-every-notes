---
status: complete
date: 2026-12-06
---

# Playwright: базовая настройка и экран входа

Выполнен согласованный базовый объём, inline одним агентом. Фаза 3 остаётся отложенной. Staging, commit и push не выполнялись.

## Изменения

- Установлены `@playwright/test` 1.65.2 и Chromium; обновлён pnpm lockfile. Остальные версии зависимостей не обновлялись; изменились ссылки на optional peer dependency Playwright у Next.js.
- `playwright.config.ts`: Chromium, отдельная папка `tests/e2e`, HTML-отчёт, trace и screenshot при ошибке, автоматический запуск и остановка Next.js на `127.0.0.1:3200`. Занятый порт вызывает ошибку вместо подключения к чужому серверу.
- Гостевой сервер использует синтетические настройки авторизации и адрес недоступной тестовой БД. Запрос OAuth в сценарии ошибки перехватывается через `page.route`; настоящие реквизиты, PostgreSQL и аккаунты не требуются.
- В `next.config.ts` добавлен отдельный кеш `.next/playwright` для `PLAYWRIGHT_TEST=1`. Next.js добавил соответствующие пути генерируемых типов в `tsconfig.json`; форматирование сохранено по Prettier.
- Добавлены команды `test:e2e`, `test:e2e:ui`, `test:e2e:report`, исключения результатов из Git, ESLint и Prettier, инструкция в `docs/development.md`.
- Четыре теста: экран входа гостя, сообщение ошибки callback, сообщение истёкшей сессии, две попытки входа после ответа 503. Локатор ошибки учитывает дополнительный `role=alert` служебного announcer Next.js.

## Проверки

- `pnpm test:e2e` — 4/4 passed, 3.7 с. Выполнен с доступом к локальному порту и Chromium вне sandbox: внутри sandbox сервер не мог слушать порт (`EPERM`).
- `pnpm test` — 29/29 passed.
- `pnpm typecheck` — passed, включая типы тестового Next.js-сервера.
- `pnpm lint playwright.config.ts tests/e2e/sign-in.spec.ts next.config.ts eslint.config.mjs` — passed.
- `pnpm exec prettier --check playwright.config.ts tests/e2e/sign-in.spec.ts next.config.ts tsconfig.json package.json eslint.config.mjs` — passed.
- `git diff --check` — passed; итоговый diff просмотрен, результаты исключаются через `.gitignore`.
- Индекс `ast-index` обновлён после изменения исходников.

## Ограничения

Реальный обмен OAuth-кода с Яндексом, CRUD заметок, другие браузеры, интерактивный UI-режим и production-сборка не проверялись. Они не входят в согласованный базовый объём. Браузерные тесты проверяют интерфейс на dev-сервере; их нельзя считать приёмкой production-деплоя.
