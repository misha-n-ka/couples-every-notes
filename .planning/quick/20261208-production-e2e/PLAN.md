---
status: complete
date: 2026-12-08
completed: 2026-12-09
---

# E2E проверяет результат production-сборки

Пользователь согласовал изменение схемы CI и отдельно разрешил локальную Docker production-сборку и e2e на одноразовой БД. Исходное дерево чистое, HEAD `f19ba63`.

## Объём

1. Сохранить быстрые checks первым этапом. После них Docker build создаёт образ и публикует tar как artifact текущего workflow. Выдаёт immutable image ID и artifact ID.
2. Две e2e-matrix ветви зависят от build, скачивают именно этот artifact, загружают образ и проверяют image ID. Runtime runner не собирает/не скачивает образ и не запускает next dev.
3. Новый runner принимает только локальный `sha256:` image ID и suite guest/flows; создаёт собственную сеть/PG/app, запускает миграции и production `next start` из образа. Host fixtures получают отдельный loopback DSN. После тестов/ошибок удаляются только созданные ресурсы.
4. Сохранить локальные dev-команды. Production Playwright отключает webServer целиком. Тесты, auth, deployment validator и Dockerfile не ослабляются.
5. Прогнать свежую сборку, оба набора e2e, статические/негативные проверки и независимое ревью. Сохранить фактические результаты и ограничения.

## Границы

Публичный deployment-env validator требует HTTPS origin и отвергает loopback. Поэтому e2e override команды контейнера запускает миграции и production-сервер с локальным HTTP origin, сохраняя сам образ и NODE_ENV=production. Штатный CMD/check-env для публичного HTTPS, реальный Яндекс OAuth и облачная инфраструктура этим тестом не проверяются. Production guard не меняется.

Root: workflow, package.json, документы. Worker: production runner, общие тестовые константы и Playwright config. Tester: тесты и прогоны, reviewer: только чтение. Не отменять чужие изменения, без staging/commit/push/деплоя. Новые зависимости приложения не нужны. Следующие пункты чек-листа автоматически не запускать.
