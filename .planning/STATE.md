---
gsd_state_version: "1.0"
milestone: v1.0
milestone_name: MVP
current_phase: "06"
current_phase_name: Безопасность и приёмка
status: executing
stopped_at: 06-01 и 06-02 выполнены. 06-03 ожидает подтверждений по Timeweb и ревью PR.
last_updated: "2026-12-30T10:33:44Z"
last_activity: 2026-12-30
last_activity_desc: 06-01 и 06-02 выполнены. 06-03 ожидает подтверждений по Timeweb и ревью PR.
progress:
  total_phases: 7
  completed_phases: 6
  total_plans: 22
  completed_plans: 20
  percent: 86
---

# Project State

## Project Reference

See: [PROJECT.md](PROJECT.md)

**Core value:** Желания и совместные планы пары в одном месте с приватностью личных идей.
**Current focus:** [Фаза 6 — безопасность и приёмка](ROADMAP.md#phase-6-безопасность-и-приёмка). [Результаты аудита](phases/06-bezopasnost-i-priemka/06-SECURITY.md).

## Current Position

Phase: 06 of 7 (Безопасность и приёмка)
Plan: 2 из 4 по SEC-01 и SEC-02
Status: Executing
Last activity: 2026-12-30 — пройдены локальные проверки, исправлен отзыв предыдущей сессии при повторном входе.
Progress: [█████████░] 86% (6 из 7 фаз)

## Последние подтверждённые результаты

- [Фаза 5 принята локально](phases/05-vyhod-iz-pary/05-UAT.md). [PR #36](https://github.com/misha-n-ka/couples-every-notes/pull/36) вошёл в main коммитом `958db5e`. На финальном коммите ветки `388c701` прошли checks, build, оба набора E2E, ci-gate и codex-review. Итоговая проверка всех фаз по SEC-01 и SEC-02 ещё предстоит.

- Фаза 03.1 · реализация и доработки ассистента влиты в `main`. Строгие схемы `assistant_intent` и `assistant_recommendation` вошли в `a94c064`. На вершинах PR #27–#29 и #31 прошли CI и `codex-review`. [PR #31](https://github.com/misha-n-ka/couples-every-notes/pull/31) · [Прогоны и границы проверки](phases/03.1-ai-assistent-po-zametkam-i-sobytiyam/03.1-UAT.md#сверка-с-github).
- Выпуск ассистента — `v0.4.3` из `5e7a10b`. Владелец подтвердил ответы `gpt-6-luna` через Timeweb AI Gateway и лимит 100 ₽ в день. Сценарии обеих схем проверены через интерфейс. [Ветка deploy](https://github.com/misha-n-ka/couples-every-notes/tree/deploy) · [Наблюдение в production](phases/03.1-ai-assistent-po-zametkam-i-sobytiyam/03.1-UAT.md#наблюдение-в-production).
- Активный ruleset для основной ветки требует `ci-gate` и `codex-review` с актуальной базой и без исключений для обхода. [Ruleset](https://github.com/misha-n-ka/couples-every-notes/rules/29041904).
- [PR #23](https://github.com/misha-n-ka/couples-every-notes/pull/23) вошёл в `main` после исправления передачи параметров Яндекса в тестовый сервер. [CI](https://github.com/misha-n-ka/couples-every-notes/actions/runs/50661233866) и повторное ревью завершены. Локально на одном production-образе прошли guest 4/4 и flows 11/11, модульные тесты 48/48. Внешний OAuth имитировался.
- [PR #24](https://github.com/misha-n-ka/couples-every-notes/pull/24) добавил значок календаря для заметок с расписанием, выделил ближайшие события и обновил расположение кнопок приглашения. [CI прошёл](https://github.com/misha-n-ka/couples-every-notes/actions/runs/50663448938).
- 2026-12-20 пользователь подтвердил, что авторизация через Яндекс развёрнута и работает корректно. Подробные результаты отдельных сценариев OAuth не зафиксированы.
- Текущие версии CI и healthcheck описаны в [руководстве по разработке](../docs/development.md#github-actions) и [руководстве по развёртыванию](../docs/deployment.md). Результаты подготовительного [аудита безопасности](SECURITY.md) и [проверки публикации](PUBLICATION-REVIEW.md) зафиксированы отдельно.

## Accumulated Context

### Decisions

- Фаза 03.1 · 29 декабря согласовано хранение одного личного диалога в PostgreSQL. Сохраняются доступ старых записей по категориям и одна серверная модель. План и параметры миграции 0004 согласованы. В [сравнение моделей](phases/03.1-ai-assistent-po-zametkam-i-sobytiyam/03.1-RESEARCH.md) включена GPT-6 Luna. В production используется GPT-6 Luna. Условия передачи данных требуют подтверждения.

- Вход через Яндекс ID заменил пароли приложения. Связь старого аккаунта выполняется из активной сессии. Автоматическое объединение по email отключено. [Требования к аккаунтам](REQUIREMENTS.md#аккаунты-и-пространства).
- С 2026-12-04 у заметок два режима доступа, «Общая» и «Личная». Флаг «Секретная» скрывает личную заметку с «Главной» и оставляет её в разделе «Секретные». Это решение принято после обсуждения фазы 3. При локальной смене схемы прежняя dev-база была пересоздана. [Требования к видимости](REQUIREMENTS.md#видимость-и-права).
- Повторное создание заметки после удаления с тем же `operationKey` допустимо. Лимит считает события создания независимо от удаления заметок. [Решение и проверки](quick/20261206-note-spam-protection/SUMMARY.md).

### Pending Todos

- [Фаза 6](TEST-PLAN.md#ассистент-в-фазе-6) — проверить состав запросов, предупреждение и доступность. T-03.1-12 остаётся открытым для чувствительных данных и не блокирует учебную демонстрацию на синтетических данных.

- Проверить блокировку merge при ошибке на контрольном PR. Наличие обязательного `ci-gate` подтверждено конфигурацией GitHub. [Критерии приёмки CI](quick/20261206-ci-cd/SUMMARY.md).
- Проверить на Timeweb сохранение заметки, облачную БД и резервное копирование. Сверить `AUTH_TRUSTED_IP_HEADER` с актуальной настройкой прокси. [Инструкция и приёмка](../docs/deployment.md#проверка-после-деплоя).
- После выпуска проверить возврат к приглашению через реальный Яндекс ID в браузере телефона и компьютера. [Контекст фазы 3](phases/03-priglashenie-partnera-i-obschie-zametki/03-CONTEXT.md).
- Проверить озвучивание уведомлений TalkBack и завершить просмотр рабочих дизайн-рекомендаций. [Приёмка фазы 2](phases/02-akkaunt-i-pervaya-lichnaya-zametka/02-UAT.md) · [Дизайн](../design.md).

### Blockers/Concerns

- До выпуска подтвердить сетевые ограничения PostgreSQL и TLS приложения. У БД есть публичный IP. Сведения о защите домена и журналов пока неполные.

- При изменении авторизации сохрани единый расчёт `X-Session-View` в `getVerifiedSession` для сессии и заметок. Если пути разойдутся, ограничь повторную проверку сессии из `useNoteRead`: при 401 или несовпадении версии она может зациклить запросы. [Серверная сессия](../lib/server/auth.ts) · [Чтение заметок](../app/private-notes.tsx).

## Session Continuity

Last session: 2026-12-30
Stopped at: 06-01 и 06-02 выполнены. 06-03 ожидает подтверждений по Timeweb и ревью PR.
Resume file: .planning/phases/06-bezopasnost-i-priemka/06-03-PLAN.md
