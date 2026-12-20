---
gsd_state_version: "1.0"
milestone: v1.0
milestone_name: MVP
current_phase: 03
current_phase_name: Приглашение партнёра и общие заметки
status: paused
stopped_at: Фаза 3 отложена до отдельного поручения. Приоритет — приёмка текущей версии для защиты.
paused_at: "2026-12-06"
last_updated: "2026-12-09"
last_activity: 2026-12-09
last_activity_desc: Завершена локальная проверка production-образа для E2E.
state_head: 54c253685d93fc67bdd4595339b006d9bbf1bd4d
progress:
  total_phases: 6
  completed_phases: 2
  total_plans: 5
  completed_plans: 5
  percent: 33
---

# Project State

## Project Reference

See: [PROJECT.md](PROJECT.md)

**Core value:** Желания и совместные планы пары в одном месте с приватностью личных идей.
**Current focus:** Приёмка текущей версии для защиты. Куратор входит через Яндекс ID и сохраняет личную заметку. [Проверка после деплоя](../docs/deployment.md#проверка-после-деплоя).

## Current Position

Phase: 03 of 6 (Приглашение партнёра и общие заметки)
Plan: Not started
Status: Paused
Last activity: 2026-12-09 — завершена локальная проверка production-образа для E2E.
Progress: 33% (2 из 6 фаз)

## Последние подтверждённые результаты

- Локально оба браузерных набора прошли на одном production-образе (guest 4/4, flows 3/3), unit/regression — 46/46. E2E использует тестовые сессии. Проверка прогона GitHub Actions остаётся открытой. [Отчёт production E2E](quick/20261208-production-e2e/SUMMARY.md).
- 2026-12-20 пользователь подтвердил, что авторизация через Яндекс развёрнута и работает корректно. Подробные результаты отдельных сценариев OAuth не зафиксированы.
- Текущие версии CI и healthcheck описаны в [руководстве по разработке](../docs/development.md#github-actions) и [руководстве по развёртыванию](../docs/deployment.md). Результаты подготовительного [аудита безопасности](SECURITY.md) и [проверки публикации](PUBLICATION-REVIEW.md) зафиксированы отдельно.

## Accumulated Context

### Decisions

- Вход через Яндекс ID заменил пароли приложения. Связь старого аккаунта выполняется из активной сессии. Автоматическое объединение по email отключено. [Требования к аккаунтам](REQUIREMENTS.md#аккаунты-и-пространства).
- С 2026-12-04 у заметок два режима доступа, «Общая» и «Личная». Флаг «Секретная» скрывает личную заметку с «Главной» и оставляет её в разделе «Секретные». Это решение принято после обсуждения фазы 3. При локальной смене схемы прежняя dev-база была пересоздана. [Требования к видимости](REQUIREMENTS.md#видимость-и-права).
- Повторное создание заметки после удаления с тем же `operationKey` допустимо. Лимит считает события создания независимо от удаления заметок. [Решение и проверки](quick/20261206-note-spam-protection/SUMMARY.md).

### Pending Todos

- Подтвердить GitHub-прогон текущего CI, обязательный `ci-gate` в ruleset `main` и блокировку merge при ошибке. [Критерии приёмки CI](quick/20261206-ci-cd/SUMMARY.md).
- Проверить на Timeweb сохранение заметки, облачную БД и резервное копирование. Сверить `AUTH_TRUSTED_IP_HEADER` с актуальной настройкой прокси. [Инструкция и приёмка](../docs/deployment.md#проверка-после-деплоя).
- При возобновлении фазы 3 учесть локальные проверки на трёх аккаунтах и проверить сохранение идентичности участников реальной пары. [Контекст фазы 3](phases/03-priglashenie-partnera-i-obschie-zametki/03-CONTEXT.md).
- Проверить озвучивание уведомлений TalkBack и завершить просмотр рабочих дизайн-рекомендаций. [Приёмка фазы 2](phases/02-akkaunt-i-pervaya-lichnaya-zametka/02-UAT.md) · [Дизайн](../design.md).

### Blockers/Concerns

- При изменении авторизации сохрани единый расчёт `X-Session-View` в `getVerifiedSession` для сессии и заметок. Если пути разойдутся, ограничь повторную проверку сессии из `useNoteRead`: при 401 или несовпадении версии она может зациклить запросы. [Серверная сессия](../lib/server/auth.ts) · [Чтение заметок](../app/private-notes.tsx).

## Session Continuity

Last session: 2026-12-09
Paused At: 2026-12-06
Stopped at: Фаза 3 отложена до отдельного поручения. Приоритет — приёмка текущей версии для защиты.
Resume file: .planning/phases/03-priglashenie-partnera-i-obschie-zametki/03-CONTEXT.md
