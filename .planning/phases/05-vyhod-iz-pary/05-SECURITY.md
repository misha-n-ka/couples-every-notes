---
phase: "05"
slug: vyhod-iz-pary
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-30"
---

# Фаза 5 · Проверка мер защиты

## Trust Boundaries

Браузер передаёт серверу идентификаторы пары, сессии и записи. Сервер проверяет права и выполняет закрытие пары в PostgreSQL. Отдельная граница проходит между сервером и провайдером AI. См. [модель угроз](../../../SECURITY.md).

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
| --- | --- | --- | --- | --- | --- | --- |
| T-05-01 | E | Закрытие пары | high | mitigate | lib/server/pair.ts, leavePair повторно проверяет участников после блокировки. Серверная вставка ограничена исходной парой и её участниками. Проверен отказ третьему аккаунту. | closed |
| T-05-02 | T | Конкурентные записи | high | mitigate | lib/server/notes.ts и pair.ts блокируют пару. Транзакция, упорядоченная блокировка аккаунтов и сверка числа копий. Проверены откат и одновременный выход. | closed |
| T-05-03 | I | Контекст AI | high | mitigate | archiveDialogs меняет версию обоих диалогов. lib/server/assistant.ts сверяет контекст до вызовов модели и после ответа. | closed |
| T-05-04 | I | История | high | mitigate | app/api/assistant/history/route.ts исключает архивные строки из продолжения. scripts/e2e/check-ai-access.ts проверяет запрос после создания новой пары. | closed |
| T-05-05 | T | Запоздалый ответ | high | mitigate | checkContext и условная запись writeDialog сверяют версию. Проверен выход во время первого вызова модели. | closed |
| T-05-06 | I | Статус и уведомление | high | mitigate | getPairStatus выбирает партнёра по текущему членству. app/api/pair/notification/route.ts ограничивает выдачу и подтверждение пользователем сессии. | closed |
| T-05-07 | S | Запрос выхода | high | mitigate | app/api/pair/[action]/route.ts проверяет Origin и X-Session-View. При повторе для старой пары возвращается 409. | closed |
| T-05-08 | I | Черновик | high | mitigate | drizzle/0007_pair_close.sql ограничивает чтение связи под RLS владельцем. updateNote проверяет профиль. Форма привязана к сессии. | closed |
| T-05-09 | T | Версия копии | high | mitigate | lib/server/notes.ts сравнивает версии исходника и заблокированной копии. Проверены конфликт и удаление. | closed |
| T-05-SC | T | Зависимости | high | mitigate | package.json и pnpm-lock.yaml не изменились относительно 097d4dc. | closed |

## Accepted Risks Log

Новых принятых рисков нет. Данные, уже отправленные провайдеру, отозвать нельзя. Отдельный риск T-03.1-12 остаётся в фазе 6.

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
| --- | --- | --- | --- | --- |
| 2026-12-30 | 10 | 10 | 0 | Codex, локальная проверка L1 |

## Sign-Off

Проверены меры из планов и [результаты тестов](05-VERIFICATION.md). Независимое ревью прав, миграции и границы контекста AI в GitHub остаётся обязательным для PR.
