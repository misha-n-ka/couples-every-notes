---
gsd_state_version: "1.0"
milestone: v1.0
milestone_name: MVP
current_phase: 03
current_phase_name: Приглашение партнёра и общие заметки
status: phase_complete
stopped_at: Фаза 3 завершена и вошла в main. Следующая фаза требует отдельного поручения.
last_updated: "2026-12-21"
last_activity: 2026-12-21
last_activity_desc: "В main вошли PR #23 и #24. Сверены результаты фаз и оставшиеся задачи."
progress:
  total_phases: 6
  completed_phases: 3
  total_plans: 8
  completed_plans: 8
  percent: 50
---

# Project State

## Project Reference

See: [PROJECT.md](PROJECT.md)

**Core value:** Желания и совместные планы пары в одном месте с приватностью личных идей.
**Current focus:** [Фаза 3](phases/03-priglashenie-partnera-i-obschie-zametki/03-01-SUMMARY.md) завершена. Следующий этап — согласование оставшихся работ по событиям и экспорту `.ics`. Расписание, месячный календарь и ближайшие события уже доступны в `main`.

## Current Position

Phase: 03 of 6 (Приглашение партнёра и общие заметки)
Plan: 03-01 … 03-03
Status: Phase 3 complete
Last activity: 2026-12-21 — приняты приглашения по ссылке и доработки интерфейса событий.
Progress: 50% (3 из 6 фаз)

## Последние подтверждённые результаты

- [PR #23](https://github.com/misha-n-ka/couples-every-notes/pull/23) вошёл в `main` после исправления передачи параметров Яндекса в тестовый сервер. [CI](https://github.com/misha-n-ka/couples-every-notes/actions/runs/50661233866) и повторное ревью завершены. Локально на одном production-образе прошли guest 4/4 и flows 11/11, модульные тесты 48/48. Внешний OAuth имитировался.
- [PR #24](https://github.com/misha-n-ka/couples-every-notes/pull/24) добавил значок календаря для заметок с расписанием, выделил ближайшие события и обновил расположение кнопок приглашения. [CI прошёл](https://github.com/misha-n-ka/couples-every-notes/actions/runs/50663448938).
- 2026-12-20 пользователь подтвердил, что авторизация через Яндекс развёрнута и работает корректно. Подробные результаты отдельных сценариев OAuth не зафиксированы.
- Текущие версии CI и healthcheck описаны в [руководстве по разработке](../docs/development.md#github-actions) и [руководстве по развёртыванию](../docs/deployment.md). Результаты подготовительного [аудита безопасности](SECURITY.md) и [проверки публикации](PUBLICATION-REVIEW.md) зафиксированы отдельно.

## Accumulated Context

### Decisions

- Вход через Яндекс ID заменил пароли приложения. Связь старого аккаунта выполняется из активной сессии. Автоматическое объединение по email отключено. [Требования к аккаунтам](REQUIREMENTS.md#аккаунты-и-пространства).
- С 2026-12-04 у заметок два режима доступа, «Общая» и «Личная». Флаг «Секретная» скрывает личную заметку с «Главной» и оставляет её в разделе «Секретные». Это решение принято после обсуждения фазы 3. При локальной смене схемы прежняя dev-база была пересоздана. [Требования к видимости](REQUIREMENTS.md#видимость-и-права).
- Повторное создание заметки после удаления с тем же `operationKey` допустимо. Лимит считает события создания независимо от удаления заметок. [Решение и проверки](quick/20261206-note-spam-protection/SUMMARY.md).

### Pending Todos

- Подтвердить обязательный `ci-gate` в ruleset `main` и блокировку merge при ошибке. [Критерии приёмки CI](quick/20261206-ci-cd/SUMMARY.md).
- Проверить на Timeweb сохранение заметки, облачную БД и резервное копирование. Сверить `AUTH_TRUSTED_IP_HEADER` с актуальной настройкой прокси. [Инструкция и приёмка](../docs/deployment.md#проверка-после-деплоя).
- После выпуска проверить возврат к приглашению через реальный Яндекс ID в браузере телефона и компьютера. [Контекст фазы 3](phases/03-priglashenie-partnera-i-obschie-zametki/03-CONTEXT.md).
- Проверить озвучивание уведомлений TalkBack и завершить просмотр рабочих дизайн-рекомендаций. [Приёмка фазы 2](phases/02-akkaunt-i-pervaya-lichnaya-zametka/02-UAT.md) · [Дизайн](../design.md).

### Blockers/Concerns

- При изменении авторизации сохрани единый расчёт `X-Session-View` в `getVerifiedSession` для сессии и заметок. Если пути разойдутся, ограничь повторную проверку сессии из `useNoteRead`: при 401 или несовпадении версии она может зациклить запросы. [Серверная сессия](../lib/server/auth.ts) · [Чтение заметок](../app/private-notes.tsx).

## Session Continuity

Last session: 2026-12-21
Stopped at: Фаза 3 завершена и вошла в main. Следующая фаза требует отдельного поручения.
Resume file: .planning/phases/03-priglashenie-partnera-i-obschie-zametki/03-01-SUMMARY.md
