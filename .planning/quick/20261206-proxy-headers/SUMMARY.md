---
status: complete
---

# Диагностика заголовков Timeweb

Дата: 2026-12-06. Добавлено временное логирование по поручению Mikhail Kirilkin; передеплой выполняет пользователь.

- В `POST /api/auth/sign-in/social`, после проверки origin и JSON, выводится одна строка `PROXY_HEADERS` с JSON: названия всех заголовков и значения только `x-real-ip`, `x-forwarded-for`, `forwarded`. Отсутствующие значения — `null`.
- Cookie, Authorization и прочие значения, тело запроса, URL и OAuth query-параметры не выводятся. Callback, проверка сессии и healthcheck не добавляют диагностических записей.
- Проверка доверенного IP сохранена: при его отсутствии ответ остаётся `503 AUTH_UNAVAILABLE`. Это диагностическое изменение, а не исправление входа.
- Добавлен тест отсутствующего доверенного IP: запись появляется до отказа, cookie и токен в неё не попадают, запрос в Better Auth не отправляется.

Проверки: `node --experimental-strip-types --test scripts/oauth-route.test.ts` — 8/8; `pnpm typecheck` — успешно; `pnpm exec eslint 'app/api/auth/[...path]/route.ts' scripts/oauth-route.test.ts` — успешно; `pnpm exec prettier --check 'app/api/auth/[...path]/route.ts' scripts/oauth-route.test.ts` — успешно; `git diff --check` — успешно.

После передеплоя нажать «Войти через Яндекс» и найти `PROXY_HEADERS` во вкладке «Логи приложения» Timeweb. После диагностики временный вывод удалить. Сборка и передеплой не выполнялись. Подготовка изменений завершена без staging, commit и push; последующим отдельным поручением пользователь разрешил коммит и отправку в текущую ветку `develop`. Изменение пока не проверено в реальном контейнере Timeweb; доверенность найденного IP-заголовка требует проверки перезаписи клиентского значения.
