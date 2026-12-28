---
gsd_state_version: "1.0"
milestone: v1.0
milestone_name: MVP
current_phase: "03.1"
current_phase_name: AI-ассистент по заметкам и событиям
status: executing
stopped_at: План 03.1-05 на шаге 05.3. Открыты ручная приёмка, проверка поставщика и заключение Codex в GitHub.
last_updated: "2026-12-28T15:02:15.000Z"
last_activity: 2026-12-28
last_activity_desc: локально проверены POST, PostgreSQL и Playwright. Подготовлены расчёт расходов и протокол 03.1-05.
state_head: cfbc383a8f0598a1d0a8b063cc747fe3b35fa68f
progress:
  total_phases: 7
  completed_phases: 3
  total_plans: 13
  completed_plans: 12
  percent: 43
---

# Project State

## Project Reference

See: [PROJECT.md](PROJECT.md)

**Core value:** Желания и совместные планы пары в одном месте с приватностью личных идей.
**Current focus:** Фаза 03.1, [приёмка ассистента](phases/03.1-ai-assistent-po-zametkam-i-sobytiyam/03.1-UAT.md).

## Current Position

Phase: 03.1 of 7 (AI-ассистент по заметкам и событиям)
Plan: 4/5 · [Планы фазы](ROADMAP.md#phase-031-ai-ассистент-по-заметкам-и-событиям)
Status: In progress — контрольная точка 05.3
Last activity: 2026-12-28 — локально проверены POST, PostgreSQL и Playwright. Подготовлены расчёт расходов и протокол 03.1-05.
Progress: [████░░░░░░] 43% (3 из 7 фаз)

## Последние подтверждённые результаты

- [PR #23](https://github.com/misha-n-ka/couples-every-notes/pull/23) вошёл в `main` после исправления передачи параметров Яндекса в тестовый сервер. [CI](https://github.com/misha-n-ka/couples-every-notes/actions/runs/50661233866) и повторное ревью завершены. Локально на одном production-образе прошли guest 4/4 и flows 11/11, модульные тесты 48/48. Внешний OAuth имитировался.
- [PR #24](https://github.com/misha-n-ka/couples-every-notes/pull/24) добавил значок календаря для заметок с расписанием, выделил ближайшие события и обновил расположение кнопок приглашения. [CI прошёл](https://github.com/misha-n-ka/couples-every-notes/actions/runs/50663448938).
- 2026-12-20 пользователь подтвердил, что авторизация через Яндекс развёрнута и работает корректно. Подробные результаты отдельных сценариев OAuth не зафиксированы.
- Текущие версии CI и healthcheck описаны в [руководстве по разработке](../docs/development.md#github-actions) и [руководстве по развёртыванию](../docs/deployment.md). Результаты подготовительного [аудита безопасности](SECURITY.md) и [проверки публикации](PUBLICATION-REVIEW.md) зафиксированы отдельно.

## Accumulated Context

### Decisions

- Фаза 03.1 · 29 декабря согласовано хранение одного личного диалога в PostgreSQL. Сохраняются доступ старых записей по категориям и одна серверная модель. План и параметры миграции 0004 согласованы. В [сравнение моделей](phases/03.1-ai-assistent-po-zametkam-i-sobytiyam/03.1-RESEARCH.md) включена GPT-6 Luna. Выбор модели и проверка условий передачи данных остаются открытыми.

- Вход через Яндекс ID заменил пароли приложения. Связь старого аккаунта выполняется из активной сессии. Автоматическое объединение по email отключено. [Требования к аккаунтам](REQUIREMENTS.md#аккаунты-и-пространства).
- С 2026-12-04 у заметок два режима доступа, «Общая» и «Личная». Флаг «Секретная» скрывает личную заметку с «Главной» и оставляет её в разделе «Секретные». Это решение принято после обсуждения фазы 3. При локальной смене схемы прежняя dev-база была пересоздана. [Требования к видимости](REQUIREMENTS.md#видимость-и-права).
- Повторное создание заметки после удаления с тем же `operationKey` допустимо. Лимит считает события создания независимо от удаления заметок. [Решение и проверки](quick/20261206-note-spam-protection/SUMMARY.md).

### Pending Todos

- Сверить CI и ревью Codex на актуальной вершине PR, подтвердить условия обработки и модель, провести ручную проверку и получить решение пользователя. [Протокол приёмки](phases/03.1-ai-assistent-po-zametkam-i-sobytiyam/03.1-UAT.md).

- Подтвердить обязательный `ci-gate` в ruleset `main` и блокировку merge при ошибке. [Критерии приёмки CI](quick/20261206-ci-cd/SUMMARY.md).
- Проверить на Timeweb сохранение заметки, облачную БД и резервное копирование. Сверить `AUTH_TRUSTED_IP_HEADER` с актуальной настройкой прокси. [Инструкция и приёмка](../docs/deployment.md#проверка-после-деплоя).
- После выпуска проверить возврат к приглашению через реальный Яндекс ID в браузере телефона и компьютера. [Контекст фазы 3](phases/03-priglashenie-partnera-i-obschie-zametki/03-CONTEXT.md).
- Проверить озвучивание уведомлений TalkBack и завершить просмотр рабочих дизайн-рекомендаций. [Приёмка фазы 2](phases/02-akkaunt-i-pervaya-lichnaya-zametka/02-UAT.md) · [Дизайн](../design.md).

### Blockers/Concerns

- При изменении авторизации сохрани единый расчёт `X-Session-View` в `getVerifiedSession` для сессии и заметок. Если пути разойдутся, ограничь повторную проверку сессии из `useNoteRead`: при 401 или несовпадении версии она может зациклить запросы. [Серверная сессия](../lib/server/auth.ts) · [Чтение заметок](../app/private-notes.tsx).

## Session Continuity

Last session: 2026-12-28
Stopped at: План 03.1-05 на шаге 05.3. Открыты ручная приёмка, проверка поставщика и заключение Codex в GitHub.
Resume file: .planning/phases/03.1-ai-assistent-po-zametkam-i-sobytiyam/03.1-UAT.md
