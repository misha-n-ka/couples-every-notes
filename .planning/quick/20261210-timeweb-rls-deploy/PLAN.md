# Выпуск миграции RLS 0002 на Timeweb

## Проверки перед выпуском

- На момент предварительной проверки `main` на GitHub указывала на `d1fbfca`, а `develop` — на `7cd3fa7`. Обе ветки содержали только миграции `0000` и `0001`. Патч из коммита `93e014f` применился к `main` без конфликтов. Выпуск включает миграцию и работу запросов под новой ролью. [Миграция](../../../drizzle/0002_note_row_security.sql) · [Код транзакций](../../../lib/server/notes.ts).
- MCP подключился к PostgreSQL 17.12 на Timeweb по TLS. Таблицы приложения и журнал миграций принадлежат `gen_user`. После изменения в панели MCP подтвердил `CREATEROLE` у владельца. Роль `couples_notes_rls` ещё не создана, RLS выключен, политик `note` нет. [Проверка MCP](../../../docs/database-acceptance.md).
- В Timeweb схема `public` предоставляет `USAGE` через `PUBLIC`. На одноразовой PostgreSQL 17.12 проверено применение `0002` с тем же набором прав на схему после выдачи `CREATEROLE`. Прямой `GRANT USAGE` вернул предупреждение, миграция завершилась, негативный SQL-тест прошёл. [Поведение GRANT в PostgreSQL](https://www.postgresql.org/docs/17/sql-grant.html#SQL-GRANT-NOTES) · [Негативный SQL-тест](../../../scripts/check-note-rls.sql).

## Последовательность выпуска

1. Сверить в Timeweb, что `DATABASE_URL` приложения использует владельца `gen_user`, и проверить наличие актуальной резервной копии. В разделе «Базы данных → кластер → Пользователи → gen_user → Привилегии» выдать `CREATE_ROLE`. Через MCP подтвердить, что у `gen_user` появился `CREATEROLE`. [Привилегии Timeweb](https://timeweb.cloud/docs/dbaas/postgresql/users-and-privileges).
2. После разрешения на отправку в `main` и автосборку подготовить выпуск с `93e014f`. Проверить список файлов. Локальные `.env.mcp-timeweb` и CA-сертификат остаются вне Git. Сверить ветку выпуска и состояние автодеплоя. [Настройки App Platform](../../../docs/deployment.md#настройки-app-platform).
3. Дождаться выпуска нужного коммита в Timeweb. В логах нового контейнера проверить `DATABASE_MIGRATIONS_OK` и готовность приложения. `/api/health` проверяет ответ процесса. Состояние PostgreSQL подтверждается отдельным запросом. [Запуск и миграции](../../../docs/deployment.md#запуск-и-миграции).
4. Вызвать `inspect_timeweb_postgres` через MCP. Ожидаются `tls: true`, `note_rls_enabled: true`, политики `note_access` и `note_insert_as_author`, `note_rls_role_exists: true` и `note_select_granted: false`. Записать фактический результат в отчёт. [Инструмент MCP](../../../.codex/timeweb-mcp.toml) · [Отчёт](../../../docs/database-acceptance.md).

Если новый выпуск остановился на миграции, сверить логи нового контейнера, права роли и состояние журнала. При уже применённой `0002` выпуск со старым журналом не пройдёт проверку `MIGRATION_HISTORY_MISMATCH`. Образ для восстановления должен содержать применённую историю миграций. [Запуск и восстановление](../../../docs/deployment.md#запуск-и-миграции).

## Результат

После завершения деплоя MCP подтвердил `note_rls_enabled: true`, наличие `note_access` и `note_insert_as_author`, роль `couples_notes_rls` и отсутствие права чтения заметок у роли MCP. Фактический ответ сохранён в [отчёте облачной проверки](../../../docs/database-acceptance.md#после-выпуска-0002).
