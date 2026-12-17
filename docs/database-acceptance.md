# Приёмка PostgreSQL, RLS и MCP

Локальная проверка RLS от 9 декабря 2026 года выполнена на одноразовой PostgreSQL 17.12 с синтетическими данными. Подключение агента к облачной PostgreSQL Timeweb проверено отдельным запросом к метаданным.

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

Публичный порт PostgreSQL на Timeweb доступен с машины агента. Сервер принял запрос на TLS, но предъявленный сертификат не содержит публичный IPv4. Для внешнего MCP-подключения с проверкой имени хоста используйте домен и CA-сертификат из вкладки «Подключение» Timeweb. Инструкция по развёртыванию приложения предусматривает подключение по приватному адресу. [Подключение к PostgreSQL на Timeweb](https://timeweb.cloud/docs/dbaas/postgresql/connect-to-database) · [Развёртывание приложения](deployment.md#база-и-переменные-окружения).

Для проверки подготовлена [конфигурация DBHub](../.codex/timeweb-mcp.toml) с одним инструментом `inspect_timeweb_postgres`. Он возвращает имя базы, роль, версию PostgreSQL, признак TLS и состояние RLS из системного каталога. Для подключения используется `verify-full`, который проверяет сертификат и имя хоста. [Настройки DBHub](https://github.com/bytebase/dbhub/blob/main/docs/config/toml.mdx).

### Что можно проверить через MCP

- Подключение агента к Timeweb. Вызов `inspect_timeweb_postgres` подтверждает вход, возвращает имя базы, роль и версию PostgreSQL.
- TLS. В ответе `tls: true` подтверждает шифрование сеанса. Настройка `verify-full` проверяет сертификат и имя хоста при подключении.
- RLS таблицы `note`. Поле `note_rls_enabled` показывает, включены ли ограничения на строки. `note_policies` перечисляет политики, а `note_rls_role_exists` показывает наличие роли приложения `couples_notes_rls`.
- Права подключения агента. Поле `note_select_granted` показывает, есть ли у роли MCP право читать хотя бы один столбец `note`.

Инструмент выполняет фиксированный запрос к системному каталогу. Негативная проверка доступа пользователей приложения использует отдельный [SQL-тест](../scripts/check-note-rls.sql) и роль приложения.

### Результат облачной проверки

Проверка CA и имени хоста Timeweb прошла, сервер согласовал TLS 1.3. Агент получил пароль из Связки ключей macOS и вызвал `inspect_timeweb_postgres` через DBHub MCP. Фактический ответ до выпуска `0002` 10 декабря 2026 года:

```json
{
  "database": "default_db",
  "role": "couples_mcp_probe",
  "version": "17.12 (Ubuntu 17.12-1.pgdg24.04+1)",
  "tls": true,
  "note_rls_enabled": false,
  "note_policies": [],
  "note_rls_role_exists": false,
  "note_select_granted": false
}
```

На момент проверки в Timeweb таблица `note` существовала с выключенным RLS. В каталоге отсутствовали её политики и роль `couples_notes_rls`. Ветка `main` на GitHub указывала на `d1fbfca` и содержала миграции только до `0001`. По настройкам проекта Timeweb развёртывается из `main`, а `pnpm start` применяет миграции из образа. Миграция `0002` находится в коммите `93e014f`, которого ещё нет в `main`. [Настройки ветки и запуска](deployment.md) · [Миграция RLS](../drizzle/0002_note_row_security.sql).

#### После выпуска `0002`

Повторный вызов `inspect_timeweb_postgres` после деплоя вернул:

```json
{
  "database": "default_db",
  "role": "couples_mcp_probe",
  "version": "17.12 (Ubuntu 17.12-1.pgdg24.04+1)",
  "tls": true,
  "note_rls_enabled": true,
  "note_policies": ["note_access", "note_insert_as_author"],
  "note_rls_role_exists": true,
  "note_select_granted": false
}
```

RLS на `public.note` включён. Действуют обе политики, роль приложения создана, у роли MCP нет права читать столбцы заметок. Во время этой проверки ветка `main` на GitHub указывала на `86eb512`. [Коммит в main](https://github.com/misha-n-ka/couples-every-notes/commit/86eb51220535cec6175807a329bc36a2dde08dbe).

Негативный SQL-тест с включённым RLS выполнен в одноразовой локальной базе, описанной ниже.

### Логин для проверки на Timeweb

Подключитесь администратором к нужной базе в `psql` и создайте отдельный логин `couples_mcp_probe`. Замените `your_database` на имя этой базы. Доступа к таблицам приложения для проверки не требуется. Команда `\password` запросит пароль интерактивно. [Роли в Timeweb](https://timeweb.cloud/docs/dbaas/postgresql/users-and-privileges) · [Команды psql](https://www.postgresql.org/docs/17/app-psql.html).

```sql
CREATE ROLE couples_mcp_probe LOGIN NOINHERIT
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT CONNECT ON DATABASE "your_database" TO couples_mcp_probe;
ALTER ROLE couples_mcp_probe SET default_transaction_read_only = on;
\password couples_mcp_probe
```

Откройте в Timeweb «Базы данных → нужный кластер → Подключение». В списке «Способ подключения» выберите «Командная строка». В отдельном списке «Тип подключения» выберите «Домен». Домен и порт возьмите из команды подключения. CA-файл доступен по ссылке «Скачать сертификат», которая ведёт на публичный корневой сертификат Timeweb. В `COUPLES_MCP_CA_FILE` укажите абсолютный путь к нему. [Настройка TLS в Timeweb](https://timeweb.cloud/docs/dbaas/postgresql/connect-to-database#настройка-подключения-по-tls) · [Корневой сертификат Timeweb](https://st.timeweb.com/cloud-static/ca.crt).

При включении защищённого подключения панель предупреждает о смене реквизитов и возможном разрыве соединений. Перед переключением рабочего кластера нужно сверить, как это затронет приватный адрес и `DATABASE_URL` приложения, а также другие подключённые клиенты.

### Пароль в Связке ключей macOS

В приложении «Связка ключей» создайте запись пароля в связке «Вход». Имя записи — `couples-dashboard-timeweb-mcp`, учётная запись — `couples_mcp_probe`. Укажите пароль этого пользователя PostgreSQL. В URL ниже оставьте имя пользователя и адрес базы. [Создание записи пароля в Связке ключей](https://support.apple.com/guide/keychain-access/kyca699a9058/mac).

```dotenv
COUPLES_MCP_DATABASE_URL="postgresql://couples_mcp_probe@TLS_HOST:PORT/DATABASE"
COUPLES_MCP_CA_FILE="/absolute/path/timeweb-ca.crt"
COUPLES_MCP_KEYCHAIN_SERVICE="couples-dashboard-timeweb-mcp"
```

Сохраните настройки в игнорируемый Git файл `.env.mcp-timeweb`. Запуск из корня проекта читает пароль из указанной записи и передаёт его DBHub в окружении процесса. Если macOS запрашивает доступ к записи, подтвердите его в системном диалоге.

```bash
sh scripts/run-timeweb-mcp.sh
```

Запуск также поддерживает URL с паролем. Для этого оставьте `COUPLES_MCP_KEYCHAIN_SERVICE` пустым или уберите его из файла. Специальные символы пароля внутри URL должны быть закодированы.

Для подтверждения подключения вызовите `inspect_timeweb_postgres`. Ожидаемый результат для Timeweb содержит `role: couples_mcp_probe` и `tls: true`. Значение `note_rls_enabled` показывает, включён ли RLS для таблицы `note`. Оно будет `null`, если таблицы ещё нет.

Конфигурация проверена с DBHub 1.6.0 на одноразовой локальной PostgreSQL 17.12. MCP опубликовал один инструмент, а вызов по TLS с проверкой сертификата и имени хоста вернул `tls: true`.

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
