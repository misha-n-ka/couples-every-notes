# Приёмка PostgreSQL, RLS и MCP

Проверка от 9 декабря 2026 года выполнена на одноразовой локальной PostgreSQL 17.12 с синтетическими данными.

## Подключение агента по MCP

Агент запустил PostgreSQL MCP-сервер `@modelcontextprotocol/server-postgres@0.6.2` по stdio, получил список инструментов и вызвал `query`. Запрос к `pg_class` и `pg_policies` вернул:

```text
MCP server: example-servers/postgres tool: query
database: couples_rls_check
role: couples_mcp_probe
version: 17.12 (Debian 17.12-1.pgdg12+1)
rls_enabled: true
can_read_notes: false
policies: note_access, note_insert_as_author
```

Роль `couples_mcp_probe` имела право подключаться и читать метаданные. Для воспроизведения заведите отдельный непривилегированный логин в одноразовом кластере. Передайте его строку подключения через переменную `COUPLES_MCP_DATABASE_URL` в окружение запуска Codex. Пример для локального `config.toml`. [Формат настроек Codex MCP](https://developers.openai.com/codex/mcp).

```toml
[mcp_servers.couples_postgres]
command = "sh"
args = ["-c", 'exec npx -y @modelcontextprotocol/server-postgres@0.6.2 "${COUPLES_MCP_DATABASE_URL:?}"']
env_vars = ["COUPLES_MCP_DATABASE_URL"]
startup_timeout_sec = 30
```

Этот архивный MCP-сервер использовался для локальной демонстрации. Подключение ограничено одноразовой БД. Вызов `query` можно повторить со следующим запросом:

```sql
SELECT current_database() AS database, current_user AS role,
       current_setting('server_version') AS version, c.relrowsecurity AS rls_enabled,
       has_table_privilege(current_user, 'public.note', 'SELECT') AS can_read_notes,
       ARRAY(SELECT policyname::text FROM pg_policies
             WHERE schemaname = 'public' AND tablename = 'note'
             ORDER BY policyname) AS policies
FROM pg_class c WHERE c.oid = 'public.note'::regclass;
```

## Подключение к PostgreSQL на Timeweb

По данным владельца проекта, кластер Timeweb доступен по публичному IPv4. Для внешнего подключения MCP можно использовать домен кластера с TLS и доверенным CA из вкладки «Подключение» Timeweb. Инструкция по развёртыванию приложения предусматривает подключение по приватному адресу. [Подключение к PostgreSQL на Timeweb](https://timeweb.cloud/docs/dbaas/postgresql/connect-to-database) · [Развёртывание приложения](deployment.md#база-и-переменные-окружения).

Фактический MCP-сеанс с этим кластером пока не проверен. Чтобы подтвердить подключение, достаточно отдельного непривилегированного логина и вызова `query` с `SELECT current_database(), current_user`. Если запрос возвращает имя базы и пользователя, MCP-сервер смог подключиться и выполнить SQL.

## Миграции и политики RLS

Миграция — версия изменений базы данных, записанная в SQL-файле. Когда миграция применяется, PostgreSQL выполняет команды из файла и сохраняет новые правила в базе. Например, первая миграция создаёт таблицу `note`, а миграция `0002` включает RLS для этой таблицы и устанавливает две политики. [Создание таблицы](../drizzle/0000_right_unus.sql) · [Миграция RLS](../drizzle/0002_note_row_security.sql).

- `note_access` разрешает работать с личной заметкой её автору, а с общей — участникам её пары.
- `note_insert_as_author` проверяет при создании заметки, что автором указан текущий пользователь.

Политики действуют для запросов под ролью `couples_notes_rls`. У неё нет права входа, `SUPERUSER`, `BYPASSRLS` или права менять поля авторства и пространства.

Next.js проверяет сессию Better Auth. Сервис использует `SET LOCAL ROLE` и `set_config(..., true)`, чтобы роль и ID пользователя действовали только до конца текущей транзакции. PostgreSQL доверяет этому ID от сервера. SQL-клиент с правом `SET ROLE couples_notes_rls` может сам подставить ID пользователя, поэтому эту роль получает только серверное подключение. Владелец таблицы сохраняет штатный обход RLS для обслуживания. Пользователи приложения работают через HTTP. [Код транзакций](../lib/server/notes.ts) · [Правила RLS в PostgreSQL](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).

## Негативная проверка напрямую в БД

Негативный тест проверяет действие, которое должно быть запрещено. Скрипт создаёт секретную заметку пользователя A и сначала читает её по UUID с контекстом A. Это подтверждает, что заметка существует и запрос работает. Затем скрипт указывает партнёра B в качестве текущего пользователя и повторяет запрос по тому же UUID. SQL отбирает запись только по UUID, поэтому отсутствие строки для B, а также ноль изменений при `UPDATE` и `DELETE`, показывают, что ограничение применил сам PostgreSQL. [Шаги прямой проверки](../scripts/check-note-rls.sql).

На свежей локальной БД примените миграции владельцем с `CREATEROLE`, передав его URL через `DATABASE_URL`. Скрипт создаёт тестовую пару и заметки внутри транзакции, выполняет запросы от `couples_notes_rls` и откатывает данные.

```bash
node scripts/migrate.mjs
psql "$DATABASE_URL" -X -f scripts/check-note-rls.sql
```

| Контекст | Фактический результат |
| --- | --- |
| Рабочая роль `couples_notes_rls` | `row_security_active('public.note') = true` |
| Автор, явный UUID секретного события | `SELECT` вернул 1 строку |
| Партнёр, тот же UUID | `SELECT`, `UPDATE` и `DELETE` затронули по 0 строк |
| Партнёр, UUID общей заметки | `UPDATE` изменил 1 строку |
| Партнёр, вставка общей заметки с чужим авторством | PostgreSQL отклонил `INSERT` с SQLSTATE `42501` |
| Посторонний и отсутствие ID пользователя | `SELECT` вернул 0 строк |

Фрагмент вывода `psql` из локального прогона 9 декабря 2026 года:

```text
NOTICE:  role=couples_notes_rls, row_security_active=true
NOTICE:  author: secret SELECT 1
NOTICE:  partner: secret SELECT 0, UPDATE 0, DELETE 0
NOTICE:  partner: shared UPDATE 1
NOTICE:  partner: forged author INSERT rejected (SQLSTATE 42501)
NOTICE:  outsider: secret and shared SELECT 0
NOTICE:  without identity: SELECT 0
```

Миграции успешно применились под владельцем без `SUPERUSER` и `BYPASSRLS`, повторный запуск также прошёл. [Прямой SQL-тест](../scripts/check-note-rls.sql) и [интеграция серверного слоя](../scripts/publication.integration.ts) завершились успешно.

## Проверка через API

Существующий браузерный тест проверяет `404` на реальный ID секретного события при запросе от другого аккаунта. Прямой SQL выше использует только PostgreSQL, где проверяется также изменение и удаление чужой строки. Для этого изменения сборка и повторный браузерный прогон не выполнялись. [Сценарий Playwright](../tests/e2e/notes-flows.spec.ts) · [Ранее зафиксированный результат](../.planning/E2E-ACCEPTANCE.md#пройденные-сценарии).
