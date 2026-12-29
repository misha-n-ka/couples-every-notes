---
phase: 05-vyhod-iz-pary
status: passed
covered_digest: v4:sha256:4c8e99d44ffb9493def4f10005734f1c6b5ecd642841af2a27e863898cab91ff
covered_files:
  - ".planning/phases/05-vyhod-iz-pary/05-01-PLAN.md"
  - ".planning/phases/05-vyhod-iz-pary/05-01-SUMMARY.md"
  - ".planning/phases/05-vyhod-iz-pary/05-02-PLAN.md"
  - ".planning/phases/05-vyhod-iz-pary/05-02-SUMMARY.md"
  - ".planning/phases/05-vyhod-iz-pary/05-03-PLAN.md"
  - ".planning/phases/05-vyhod-iz-pary/05-03-SUMMARY.md"
  - ".planning/phases/05-vyhod-iz-pary/05-04-PLAN.md"
  - ".planning/phases/05-vyhod-iz-pary/05-04-SUMMARY.md"
  - "app/account-page.tsx"
  - "app/api/ai/settings/route.ts"
  - "app/api/assistant/history/route.ts"
  - "app/api/notes/[id]/route.ts"
  - "app/api/notes/route.ts"
  - "app/api/pair/[action]/route.ts"
  - "app/api/pair/notification/route.ts"
  - "app/assistant/chat.tsx"
  - "app/globals.css"
  - "app/note-events.tsx"
  - "app/pair-notice.tsx"
  - "app/private-notes.tsx"
  - "app/settings/ai-settings.tsx"
  - "app/settings/leave-pair.tsx"
  - "app/settings/page.tsx"
  - "drizzle/0007_pair_close.sql"
  - "drizzle/meta/0007_snapshot.json"
  - "drizzle/meta/_journal.json"
  - "lib/private-note.ts"
  - "lib/server/notes.ts"
  - "lib/server/pair.ts"
  - "lib/server/schema.ts"
  - "scripts/assistant.test.ts"
  - "scripts/e2e/check-ai-access.ts"
  - "scripts/security-boundaries.test.ts"
  - "tests/e2e/notes-flows.spec.ts"
  - "tests/e2e/pair-flows.spec.ts"
verified: "2026-12-30"
---

# Фаза 5 · Локальная проверка

Выполнены четыре плана ACC-06 и исправления D-08. Проверка GSD через gsd-verifier на gpt-6.2-sol выявила устаревший список после нажатия старой карточки и пробелы в тестах. Исправления проверены последующим прогоном основного агента.

| Область | Результат |
| --- | --- |
| Типы, lint, сборка | pnpm typecheck, pnpm lint и pnpm build с синтетическими настройками прошли |
| Модульные проверки | pnpm test, 98 из 98 |
| Гостевой Chromium | pnpm test:e2e, 4 из 4 |
| Chromium и изолированная PostgreSQL | pnpm test:e2e:flows, 34 из 34. Пройдены проверки миграций и доступа AI |
| TC-ACC-06A–C, G | Копии, оба вида расписания, отказ постороннему, одновременный выход, откат, повтор после создания другой пары, 1001 запись |
| TC-ACC-06D | Архив из 32 сообщений, остановка между вызовами, проверка продолжения после новой пары и состава запросов с подменным провайдером |
| TC-ACC-06E–F | Подтверждение и отмена, однократное уведомление при повторном открытии, обновление активной вкладки, черновик, конфликт версий и удалённая копия |
| D-08 | В Chromium на 320 и 1280 px формы создания и изменения помещаются по ширине. На узком экране доступна вертикальная прокрутка. Проверены ширина и центрирование отметок 5 и 15 числа |

[Ручная приёмка выхода](05-UAT.md) пройдена 30 декабря. [Проверены меры защиты фазы](05-SECURITY.md).

Повторная сверка gsd-verifier подтвердила обновление активной вкладки, проверку редактора и календаря, сохранение расписаний и изоляцию контекста после смены пары. Блокирующих замечаний по локальной приёмке нет.

## Ограничения

Ручная проверка на реальных устройствах, озвучивание, физический офлайн и независимое ревью Codex в GitHub остаются открытыми. Сбой после показа уведомления до подтверждения может привести к повторной доставке. Реальные запросы провайдеру и деплой не выполнялись. [Сценарии приёмки](05-UAT.md).
