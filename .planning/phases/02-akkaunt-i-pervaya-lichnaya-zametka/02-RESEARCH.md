# Фаза 2. Аккаунт и первая личная заметка

**Дата исследования** — 2026-11-28
**Область** — Next.js App Router, сессии и почта, приватные заметки в PostgreSQL.
**Уверенность** — средняя для совместной работы выбранных версий, высокая для прочитанных исходников и опубликованных метаданных.

<user_constraints>

## User Constraints

### Согласованные решения

- **D-01:** Один публичный сценарий со входом по почте и паролю, самостоятельной регистрацией, подтверждением почты и восстановлением пароля.
- **D-02:** Пользователь без пары создаёт и читает свои приватные заметки. Права определяются по серверной сессии. Приватные записи видны в «Моём» и скрыты на «Главной».
- **D-03:** Стек проекта — Next.js, React и TypeScript, Better Auth для аккаунтов и сессий, Drizzle и локальный PostgreSQL для хранения. Облачный PostgreSQL подключается при подготовке к сдаче.
- **D-04:** Интерфейс использует существующую дизайн-систему. При ошибке создания форма сохраняет ввод, уведомление содержит публичный код. При сбое отдельный экран предлагает загрузить данные повторно.
- **D-05:** Идентификаторы профиля и пространства, авторство и права должны сохраняться при добавлении способов входа. Фактическая миграция пользователей отложена.

### Решения технического плана

Способ запуска локальной базы и почты, выбор совместимых версий, точная схема и серверные границы относятся к техническому плану. Для публичного окружения нужны реальные SMTP-настройки, согласованные перед сдачей. Пользователь согласовал порядок фаз 28 ноября 2026 года. Конкретная смета, версии и интерфейсы текущим согласованием не закреплены.

### Границы фазы

Куратор регистрируется с новым адресом, подтверждает почту, входит, создаёт приватную заметку в «Моём» и видит её после перезагрузки и повторного входа. Доступно восстановление пароля. Данные сохраняются в PostgreSQL. Этап включает обработку ошибок записи и восстановления связи, а также проверку совместимости модели с добавлением новых способов входа.

Фаза 3 охватывает приглашения, права партнёра, редактирование и удаление заметок, обязательства по темам. Фаза 4 охватывает события и экспорт. Фаза 6 завершает независимую проверку и подтверждает рабочую конфигурацию Timeweb. Данные текущего прототипа служат примерами интерфейса. В пользовательских данных такой заполненности по умолчанию нет.

</user_constraints>

## Project Constraints (from AGENTS.md)

- Сохранить пользовательские изменения. Ограничить diff файлами задачи. Staging, коммит и отправка требуют отдельного поручения. Секреты, signing data и машинные настройки держать вне отслеживаемых файлов и отчётов. [VERIFIED: AGENTS.md:3-8]
- Следовать форматированию и ближайшему коду. Использовать строгую типизацию и явную обработку ошибок, сохранять небольшие изменения, проверить потребителей изменённых контрактов. Использовать существующие зависимости, UI и паттерны, если они покрывают задачу. Объяснять важные решения на примерах TypeScript, React и Next.js из проекта. [VERIFIED: AGENTS.md:10-22] [CITED: глобальные инструкции AGENTS.md из задачи]
- Проект разрешает необходимые минимальные проверки, а текущая задача ограничена исследованием. Для выполнения сообщать команды и результаты, пропуски, открытые вопросы и итоговый diff. [VERIFIED: AGENTS.md:18-27]
- Разделять ответственность агентов, сохранять параллельные изменения и проверять совместимость результата. Планирование и реализацию вести по GSD, реализацию начинать после согласования. Наследование модели задано как `model_profile: inherit`. Политика Git из AGENTS.md действует и для GSD. [VERIFIED: AGENTS.md:29-46]
- Для структурных запросов использовать `ast-index` из корня и обновлять индекс после изменений исходников или смены ветки. Fallback `rg` здесь допустим из-за ошибки доступа к блокировке кеша `ast-index stats`. Для документов и конфигурации используется `rg`. Проектное правило проверки планов записано дословно как `plan_review.source_grounding_authority: grep`. Встроенные `intel` и `graphify` отключены. Перед изменением Next.js читать установленную документацию по нужным API и учитывать deprecation notices. [VERIFIED: AGENTS.md:48-67]

## Summary

Сохранить App Router и визуальные компоненты. Перенести доверенные данные, сессию, проверку владельца и запись из клиентского состояния в компактный слой серверного доступа. В текущем прототипе `const [notes, setNotes] = React.useState<Note[]>(initialNotes)` и ``id: `note-${Date.now()}`, author: "me"`` отражают временную модель. `export type NoteVisibility = "shared" | "partner" | "private"` и `export type NoteAuthor = "me" | "partner"` описывают представление интерфейса. Удалить демонстрационные записи из фактического потока данных, а состояние React использовать для UI. [VERIFIED: app/page.tsx:804-825,877-895] [VERIFIED: lib/notes.ts:1-2] [VERIFIED: node_modules/next/dist/docs/01-app/02-guides/data-security.md:56-66]

**Рекомендация** — взять версии ниже, Node 24 LTS и локальные PostgreSQL 17 + Mailpit. Разделить идентификатор учётной записи и UUID профиля приложения. В фазе 2 проверить создание и приватное чтение из PostgreSQL, стабильность реального профиля и заметки, а для пары — контракт на синтетической модели. Сценарий с реальным пространством и членством повторить после появления схемы в фазе 3. [VERIFIED: .planning/ROADMAP.md:45-73] [CITED: https://timeweb.cloud/docs/apps/faq] [CITED: https://timeweb.cloud/services/dbaas]

## Architectural Responsibility Map

| Возможность | Основной уровень | Дополнительный уровень | Ответственность |
|---|---|---|---|
| Гостевой экран, адаптивная форма и восстановление загрузки | Browser / Client | Frontend Server (SSR) | Первый экран выбирает сервер по сессии. React управляет полями, статусом сохранения, повторной загрузкой и видимым сообщением. [VERIFIED: design.md:283-285,294-311] |
| Регистрация, подтверждение, восстановление и сессии | API / Backend | Database / Storage, SMTP | Better Auth выполняет операции с учётными записями и сессиями. Nodemailer доставляет подготовленное библиотекой письмо, Mailpit принимает локальные письма. [CITED: https://better-auth.com/docs/concepts/email] [CITED: https://nodemailer.com/smtp] [CITED: https://mailpit.axllent.org/docs/install/docker/] |
| Профиль и создание / чтение приватной заметки | API / Backend | Database / Storage | Сервер определяет профиль по проверенной сессии, накладывает предикаты владельца, отдаёт минимальный DTO. PostgreSQL обеспечивает уникальность и сохранение. [VERIFIED: node_modules/next/dist/docs/01-app/02-guides/data-security.md:56-66] [CITED: https://www.postgresql.org/docs/17/ddl-constraints.html] |
| Совместимость с будущим способом входа | Database / Storage | API / Backend | Предлагаемый контракт хранит связь идентичности с профилем отдельно от ссылок на автора, пространство и членство. [VERIFIED: .planning/REQUIREMENTS.md:72-75] |

<phase_requirements>

## Phase Requirements

| ID | Объём фазы | Опора для плана |
|---|---|---|
| WEB-01 | Адаптивный сценарий и «Обновить» в открытом приложении | Повтор серверного чтения при сетевом сбое, ручной прогон на двух размерах. [VERIFIED: .planning/REQUIREMENTS.md:9-11] |
| ACC-01 | Самостоятельная регистрация и вход куратора | Единый публичный интерфейс, нейтральная ошибка для неверных учётных данных. [VERIFIED: .planning/REQUIREMENTS.md:13-15] [VERIFIED: design.md:305-308] |
| ACC-03 | Приватное личное пространство без пары | Связь пользователя с профилем и создание приватной заметки от имени этого профиля. Совместный доступ относится к фазе 3. [VERIFIED: .planning/REQUIREMENTS.md:16-19] [VERIFIED: .planning/ROADMAP.md:61-73] |
| ACC-04 | Подтверждение и восстановление пароля | Письма через Mailpit, срок действия, вход после подтверждения, новый пароль и отзыв старых сессий. [VERIFIED: .planning/REQUIREMENTS.md:18-19] [CITED: https://better-auth.com/docs/authentication/email-password] |
| NOTE-01 | Создание с названием, описанием и необязательной ссылкой | Серверный контракт входа, ошибка с публичным кодом и сохранённым вводом. [VERIFIED: .planning/REQUIREMENTS.md:22-24] |
| NOTE-02 | Просмотр разрешённых сохранённых заметок | Предикаты владельца для списка и отдельной записи, нейтральный отказ, минимальный DTO. [VERIFIED: .planning/REQUIREMENTS.md:24-25] [VERIFIED: design.md:299-303] |
| NOTE-06 | Сохранение после перезагрузки и повторного входа | Реальные SQL-миграции и новый запрос в другой сессии того же пользователя. Совместное чтение относится к фазе 3. [VERIFIED: .planning/REQUIREMENTS.md:26-29] [VERIFIED: .planning/ROADMAP.md:61-73] |
| MIG-01 | Постоянство внутренних ID и авторства | Изменение входного идентификатора синтетического пользователя и сверка стабильных данных. [VERIFIED: .planning/REQUIREMENTS.md:72-75] |
| MIG-02 | Привязка дополнительной идентичности к существующему профилю | Проверка на синтетических записях двух участников и пространства, с обязательным повтором для реальных таблиц фазы 3. [VERIFIED: .planning/TEST-PLAN.md:64-65] [VERIFIED: .planning/ROADMAP.md:54-73] |

</phase_requirements>

## Standard Stack

| Компонент | Точная версия / линия | Роль и источник |
|---|---|---|
| Next.js, React, React DOM, TypeScript | `"next": "16.4.5"`, `"react": "19.3.1"`, `"react-dom": "19.3.1"`, `typescript` → `version: 5.9.3` | Текущий стек проекта. Переиспользовать. [VERIFIED: package.json:19-37] [VERIFIED: pnpm-lock.yaml:26-40,69-71] |
| Better Auth | `better-auth@1.7.28`, 2026-11-24 | Кандидат для регистрации, хеширования пароля и серверных сессий. [WARNING: flagged as suspicious — verify before using.] [CITED: https://better-auth.com/docs/installation] [CITED: https://github.com/better-auth/better-auth/releases/tag/v1.7.28] [манифест](https://registry.npmjs.org/better-auth/1.7.28) |
| Drizzle adapter | `@better-auth/drizzle-adapter@1.7.28`, 2026-11-24 | Явная прямая зависимость при импорте из пакета по актуальному руководству. `better-auth` уже указывает ту же версию адаптера. [WARNING: flagged as suspicious — verify before using.] [CITED: https://better-auth.com/docs/adapters/drizzle] [манифесты](https://registry.npmjs.org/@better-auth%2fdrizzle-adapter/1.7.28) |
| Drizzle ORM и Kit | `drizzle-orm@0.45.4` (2026-10-08), `drizzle-kit@0.31.11` (2026-09-21, dev) | Запросы и миграции, стабильные ветки. У текущего руководства есть примеры с `@rc`, для этого плана использовать зафиксированные стабильные релизы. [VERIFIED: npm registry] [руководство](https://orm.drizzle.team/docs/get-started/postgresql-new) · [ORM](https://registry.npmjs.org/drizzle-orm/0.45.4) · [Kit](https://registry.npmjs.org/drizzle-kit/0.31.11) |
| node-postgres | `pg@8.23.1` (2026-09-30), `@types/pg@8.23.1` (2026-08-17, dev) | PostgreSQL-драйвер и декларации типов. [VERIFIED: npm registry] [документация](https://node-postgres.com/) · [pg](https://registry.npmjs.org/pg/8.23.1) · [типы](https://registry.npmjs.org/@types%2fpg/8.23.1) |
| Nodemailer | `nodemailer@10.6.1`, 2026-11-20 | Один SMTP-транспорт для локальной и будущей публичной среды. Пакет включает декларации `package/dist/cjs/nodemailer.d.ts` и `package/dist/esm/nodemailer.d.ts`. Использовать их. [WARNING: flagged as suspicious — verify before using.] [CITED: https://nodemailer.com/smtp] [релиз](https://github.com/nodemailer/nodemailer/releases/tag/v10.6.1) · [манифест](https://registry.npmjs.org/nodemailer/10.6.1) |
| Better Auth CLI | `auth@1.7.28`, 2026-11-24, только для генерации схемы | Разовый запуск фиксированной версии при создании схемы, если нужен генератор. Пакет `auth` зависит от `better-auth` той же версии. [WARNING: flagged as suspicious — verify before using.] [CITED: https://better-auth.com/docs/concepts/cli] [манифест](https://registry.npmjs.org/auth/1.7.28) |
| Node.js и pnpm | Node `24.x` LTS для итоговой проверки и публичной среды, pnpm `12.21.0` как исходный локальный кандидат | Зафиксировать версию рантайма для smoke. Манифест CLI требует `>=22.12.0`, манифест Nodemailer `>=20.0.0`, манифест pnpm `>=18`, локальный Next содержит `"node": ">=20.9.0"`. [VERIFIED: node_modules/next/package.json:137-139] [CITED: https://nodejs.org/en/about/previous-releases] [CITED: https://timeweb.cloud/docs/apps/faq] [манифест pnpm](https://registry.npmjs.org/pnpm/12.21.0) |
| Контейнеры Compose | `postgres:17.12-bookworm`, `axllent/mailpit:v1.34.0` | Кандидаты для воспроизводимой локальной БД и почты. Timeweb перечисляет PostgreSQL 17 как доступную линию DBaaS, выбор облачной конфигурации относится к подготовке к сдаче. [CITED: https://github.com/docker-library/official-images/blob/master/library/postgres] [CITED: https://github.com/axllent/mailpit/releases/tag/v1.34.0] [CITED: https://timeweb.cloud/services/dbaas] |

Манифест `better-auth@1.7.28` декларирует `next: ^14.0.0 || ^15.0.0 || ^16.0.0`, `react` и `react-dom: ^18.0.0 || ^19.0.0`, `pg: ^8.0.0`, `drizzle-kit: >=0.31.4 || >=1.0.0-beta.1`, `drizzle-orm: ^0.45.2 || >=1.0.0-rc.1 <2.0.0`. Адаптер декларирует тот же диапазон ORM и `@better-auth/core: ^1.7.28`, а ORM декларирует `pg: >=8`. Конкретные версии в таблице входят в эти диапазоны. Строки `engines` из манифестов подтверждают только заявленные нижние границы. Итоговую совместимость CLI, TypeScript, миграций, сессий и SMTP проверяет интеграционный прогон на Node 24. [CITED: https://registry.npmjs.org/better-auth/1.7.28] [CITED: https://registry.npmjs.org/@better-auth%2fdrizzle-adapter/1.7.28] [CITED: https://registry.npmjs.org/drizzle-orm/0.45.4]

В плане после проверки происхождения зафиксировать нужные runtime-зависимости `better-auth`, адаптер, `drizzle-orm`, `pg`, `nodemailer`. Для разработки добавить `drizzle-kit` и `@types/pg` с точными версиями. Валидацию ограниченного DTO выполнить средствами TypeScript и Web API. Для модульных и интеграционных тестов оставить `node:test`. Next.js поддерживает маркер `import 'server-only'` внутри собственного сборщика. Для миграций и тестов задействовать передачу окружения или штатный загрузчик Next.js, если потребуется, и сохранить lockfile. [VERIFIED: package.json:6-14] [VERIFIED: node_modules/next/dist/docs/01-app/02-guides/data-security.md:243-255] [CITED: https://nodejs.org/docs/latest-v24.x/api/typescript.html] [CITED: https://nextjs.org/docs/app/guides/environment-variables]

## Package Legitimacy Audit

`gsd-tools query package-legitimacy check --ecosystem npm` и чтение манифестов выполнены без установки. Порог GSD проверяет возраст последней публикации версии с порогом `minAgeDays: 30`. У четырёх строк `SUS` единственная причина `too-new`. В точных манифестах выбранных прямых пакетов `scripts.postinstall` не задан, отложенная установка должна заново сверить манифесты и lockfile, включая транзитивные lifecycle-скрипты. Политика pnpm сейчас содержит `allowBuilds:` с `sharp: true`, `unrs-resolver: true`, `msw: false`. Kit декларирует зависимость от esbuild, поэтому проверить отчёт pnpm при установке и работоспособность генерации на целевой платформе. [VERIFIED: запуск GSD package-legitimacy и чтение манифестов npm] [VERIFIED: pnpm-workspace.yaml:3-6] [CITED: https://registry.npmjs.org/drizzle-kit/0.31.11]

| Пакет | Публикация | Загрузок за неделю | Репозиторий | Вердикт | Действие |
|---|---|---:|---|---|---|
| `better-auth` | 2026-11-24 | 19 305 585 | `better-auth/better-auth` | SUS | Сверить перед установкой |
| `@better-auth/drizzle-adapter` | 2026-11-24 | 18 461 052 | `better-auth/better-auth` | SUS | Сверить перед установкой |
| `auth` | 2026-11-24 | 845 653 | `better-auth/better-auth` | SUS | Сверить перед разовым запуском, если нужен |
| `drizzle-orm` | 2026-10-08 | 45 603 083 | `drizzle-team/drizzle-orm` | OK | Кандидат подтверждён |
| `drizzle-kit` | 2026-09-21 | 38 201 594 | `drizzle-team/drizzle-orm` | OK | Кандидат подтверждён |
| `pg` | 2026-09-30 | 98 062 564 | `brianc/node-postgres` | OK | Кандидат подтверждён |
| `@types/pg` | 2026-08-17 | 96 289 789 | `DefinitelyTyped/DefinitelyTyped` | OK | Кандидат подтверждён |
| `nodemailer` | 2026-11-20 | 38 541 803 | `nodemailer/nodemailer` | SUS | Сверить перед установкой |

Данные таблицы — снимок вывода GSD и npm, `SLOP` среди кандидатов не получен. npm опубликовал подписи registry для выбранных пакетов. В endpoint аттестаций для Better Auth, адаптера, CLI, Drizzle ORM/Kit и Nodemailer доступны publish и SLSA provenance. Better Auth v1.7.28 отмечен GitHub как immutable release с проверенной подписью коммита `c70565a`, а для Nodemailer v10.6.1 GitHub показывает проверенную подпись коммита `37695fe`, совпадающего с npm `gitHead`. Наличие опубликованных подписей проверено по метаданным. Проверка цепочки доверия архива и результата установки относится к шагу исполнения. [VERIFIED: точные манифесты и attestation endpoint npm registry] [CITED: https://github.com/better-auth/better-auth/releases/tag/v1.7.28] [CITED: https://github.com/nodemailer/nodemailer/releases/tag/v10.6.1]

Объединить сверку подписей, integrity, диапазонов и известных уведомлений для пакетов `SUS` в предустановочную задачу `checkpoint:human-verify` по протоколу GSD. В исследовании сверены опубликованные исправления `1.7.7` для Better Auth/Drizzle adapter, `0.45.2` для Drizzle ORM, `10.4.1` для Nodemailer и `v1.34.0` для Mailpit. Перед установкой повторить сверку затрагивающих фазу advisory и после резолвинга проверить фактические транзитивные версии. [CITED: https://github.com/better-auth/better-auth/security/advisories/GHSA-44jh-23m7-hpcf] [CITED: https://github.com/drizzle-team/drizzle-orm/security/advisories/GHSA-gpj5-g38j-94v9] [CITED: https://github.com/nodemailer/nodemailer/security/advisories/GHSA-2g53-87p2-4qq8] [CITED: https://github.com/axllent/mailpit/releases/tag/v1.34.0]

## Architecture Patterns

### Поток данных

```mermaid
flowchart TD
    Browser["Браузер"] --> Auth["Next.js / обработчик Better Auth"]
    Browser --> Notes["Next.js / чтение и создание заметок"]
    Auth --> AuthDB[("PostgreSQL / учётные записи и сессии")]
    Auth --> SMTP["SMTP / локальный Mailpit"]
    SMTP --> Inbox["Тестовый почтовый ящик"]
    Inbox --> Browser
    Notes --> Session{"Сессия подтверждённого пользователя?"}
    Session -->|Нет| Reject["Публичный отказ"]
    Session -->|Да| DAL["Профиль, валидация и запрос по владельцу"]
    DAL --> Store[("PostgreSQL / профили и заметки")]
    Store --> DTO["Разрешённые поля заметки"]
    DTO --> Browser
```

### Границы компонентов

| Компонент | Применение в плане |
|---|---|
| App Router | Существующая страница содержит `"use client"` и `export default function Page()`. Выделить server entry для первой проверки и клиентские компоненты для форм и навигации. Добавить auth Route Handler и узкие JSON Route Handlers для заметок. Использовать Node runtime. [VERIFIED: app/page.tsx:1-5,804-817] [VERIFIED: node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md:13-51] [CITED: https://better-auth.com/docs/integrations/next] |
| Сессии и браузерный интерфейс auth | Использовать `auth.api.getSession` с заголовками запроса, `getSession` вызывается на каждом защищённом пути. Отключить `session.cookieCache` для немедленного отзыва. Публичный auth endpoint держать в границах нужных потоков, добавить no-store к персональным ответам. `sign-in/email` из точного пакета содержит `token: session.token` в JSON вместе с cookie. На границе браузера выдавать только поля UI, сохраняя `Set-Cookie`, статус и redirect. Проверить JSON входа, регистрации и получения сессии, чтобы сырой токен оставался вне клиентского DTO, логов и хранения браузера. [CITED: https://better-auth.com/docs/concepts/session-management] [VERIFIED: опубликованный архив better-auth@1.7.28, package/dist/api/routes/sign-in.mjs:360-369] |
| Слой доступа к данным | Маленький server-only модуль для сессии, профиля, выборок и создания записи. `GET` списка и отдельной заметки scoped по профилю сессии, с явным `Cache-Control: private, no-store` на персональных ответах, включая ошибки. Прямое чтение отсутствующей и чужой записи даёт одинаковый ответ без деталей. Сервер принимает только допустимую форму запроса и сам присваивает частную видимость. Реальный auth-сбой, невалидную сессию и недоступность PostgreSQL классифицировать по-разному. [VERIFIED: node_modules/next/dist/docs/01-app/02-guides/authentication.md:1507-1531] [VERIFIED: node_modules/next/dist/docs/01-app/02-guides/self-hosting.md:95-101] [VERIFIED: design.md:299-311] |
| Профиль и идентичность | Предлагаемый контракт `profile.id` — независимый UUID, `profile.authUserId` — обязательный уникальный FK к Better Auth user. Личное пространство может быть определено профилем. У заметки собственный UUID, обязательный `authorProfileId` и атрибут приватности. Email, `providerId`, идентификатор внешнего аккаунта и UI-признаки не участвуют в ключах приложения. В будущем идентичность связывается с существующим Better Auth user; app profile остаётся владельцем. [CITED: https://better-auth.com/docs/concepts/database] [VERIFIED: .planning/REQUIREMENTS.md:72-75] |
| Создание профиля | Планировать инициализацию по подтверждённой сессии, через явную same-origin мутацию или в той же транзакции, что первая запись. Выбрать единый серверный путь. Для безопасного повтора делать `INSERT … ON CONFLICT DO NOTHING` по уникальному `authUserId` и при конфликте следующим запросом прочитать существующий UUID. Проверить два параллельных вызова, повтор и отсутствие смены поля владельца. [CITED: https://orm.drizzle.team/docs/insert#on-conflict-do-nothing] [CITED: https://www.postgresql.org/docs/17/sql-insert.html] |
| Расширение в фазе 3 | Контракт хранит самостоятельный ID общего пространства и членство через `profile.id`. Два синтетических профиля и один ID пространства позволяют проверить, что смена входа оставляет ID, авторство и права неизменными. В фазе 3 проверить тот же сценарий через реальные таблицы и обработчики с двумя членами и внешним пользователем. [VERIFIED: .planning/REQUIREMENTS.md:72-75] [VERIFIED: .planning/ROADMAP.md:54-73] |
| Миграции | Одна Drizzle-схема охватывает auth-таблицы и таблицы приложения. При использовании CLI получить auth-схему из pinned `auth generate`, проверить имена, колонки, индексы и FK, после чего хранить SQL и метаданные Drizzle в репозитории. Использовать `pnpm exec drizzle-kit generate` и `pnpm exec drizzle-kit migrate` с явным окружением. Повторное применение на той же тестовой БД и запуск приложения на мигрированной пустой БД входят в проверку. [CITED: https://better-auth.com/docs/adapters/drizzle] [CITED: https://orm.drizzle.team/docs/drizzle-kit-generate] [CITED: https://orm.drizzle.team/docs/drizzle-kit-migrate] |

### Почта, ошибки и данные интерфейса

- Включить `emailAndPassword.requireEmailVerification`, `emailVerification.sendOnSignUp`, `emailAndPassword.revokeSessionsOnPasswordReset`, `verification.storeIdentifier: "hashed"` и `transaction: true` у PostgreSQL-адаптера. Оставить `autoSignInAfterVerification: false`, чтобы куратор явно вошёл после письма. В качестве начальных значений взять документированные 3600 секунд для `emailVerification.expiresIn` и `emailAndPassword.resetPasswordTokenExpiresIn`, в тестовой конфигурации управлять временем или сроком. Better Auth хеширует пароль через scrypt. Подтверждение подписано и повтор для уже подтверждённого адреса идемпотентен. Reset-токен проверяется на срок, потребляется при сбросе и не даёт второй раз изменить пароль. Отдельно подтвердить сохранение в БД хеша идентификатора сброса и отзыв действующих сессий. [CITED: https://better-auth.com/docs/reference/options] [CITED: https://better-auth.com/docs/authentication/email-password] [CITED: https://github.com/better-auth/better-auth/blob/v1.7.28/packages/better-auth/src/api/routes/email-verification.ts] [CITED: https://github.com/better-auth/better-auth/blob/v1.7.28/packages/better-auth/src/api/routes/password.ts] [VERIFIED: опубликованный архив @better-auth/drizzle-adapter@1.7.28, package/dist/index.d.mts:34-41]
- Compose публикует PostgreSQL и Mailpit на `127.0.0.1`. Локальный Node-процесс использует Mailpit SMTP `127.0.0.1:1025` с `secure: false`, без SMTP-учётных данных, UI `http://127.0.0.1:8025`. Адрес приложения один и тот же в браузере, настройке Better Auth и письмах. В публичной среде взять `secure: true` для SMTPS или `secure: false, requireTLS: true` для STARTTLS согласно SMTP-провайдеру, включить проверку сертификата, задать конечные тайм-ауты и секреты окружения. Доставлять только подготовленные библиотекой ссылки с согласованного origin и фиксированными callback. [CITED: https://mailpit.axllent.org/docs/install/docker/] [CITED: https://nodemailer.com/smtp] [CITED: https://better-auth.com/docs/concepts/email]
- Письма содержат только необходимый текст и ссылку. Для отсутствующего адреса и запроса восстановления зарегистрированного адреса UI сообщает одинаковый результат. Дать повтор подтверждения после сбоя доставки и проверять наблюдаемую ошибку SMTP в тестовой среде. Полные URL писем и токены не записывать в журналы. [CITED: https://better-auth.com/docs/authentication/email-password] [CITED: https://better-auth.com/docs/concepts/email]
- Для POST заметок проверить `Origin` по одному настроенному origin приложения, MIME и структуру JSON, ограничить размер и длины полей, разрешить необязательный абсолютный `http:` или `https:` URL. Один ближний к БД запрос должен применять владельца и ID. Текст рендерить текстом. Для фазы 2 передавать список приватных записей только экрану «Моё». При выходе очистить клиентские данные и получить заново в новой сессии. [VERIFIED: design.md:98-100,294-311] [CITED: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html] [CITED: https://node-postgres.com/features/queries]
- При отсутствии подтверждения записи сохранить черновик в открытой форме, не добавлять карточку и не повторять POST автоматически. Если возможна потеря ответа после commit, сверить результат перед повторной записью или определить стабильный ключ намерения и проверить его повтор в PostgreSQL. Ошибочные и пустые списки разводить по состоянию. Текст примера публичного кода в дизайне — `NOTE_CREATE_FAILED`. [VERIFIED: design.md:299-311]

## Don't Hand-Roll

| Задача | Использовать |
|---|---|
| Хеши паролей, подпись подтверждения, потребление reset-токена и серверные сессии | Better Auth и настройки закреплённой версии. [CITED: https://better-auth.com/docs/authentication/email-password] |
| Уникальный профиль и транзакционная согласованность | Уникальное ограничение PostgreSQL, Drizzle `onConflictDoNothing` и транзакции там, где меняются несколько записей. [CITED: https://orm.drizzle.team/docs/insert#on-conflict-do-nothing] [CITED: https://www.postgresql.org/docs/17/ddl-constraints.html] |
| Версионирование схемы и применение SQL | Команды и журнал миграций Drizzle Kit. [CITED: https://orm.drizzle.team/docs/drizzle-kit-migrate] |
| Протокол SMTP и локальный inbox | Nodemailer SMTP и Mailpit UI/API. [CITED: https://nodemailer.com/smtp] [CITED: https://mailpit.axllent.org/docs/api-v1/] |
| Компоненты форм, уведомления и экран недоступности | Существующая дизайн-система. [VERIFIED: design-system.md:67-75] |

## Common Pitfalls

- **Фильтрация в интерфейсе.** Текущий `visibleNotes = notes.filter(` работает с уже загруженными объектами. Проверять чужой ID, список и отсутствие контрольной метки в ответах двух браузерных сессий. [VERIFIED: app/page.tsx:819-846] [VERIFIED: .planning/TEST-PLAN.md:79-83]
- **Авторизация только в layout/proxy.** Вызывать серверную проверку у чтения и записи. Динамический App Router и явный HTTP no-store решают разные уровни кеширования. [VERIFIED: node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md:49-51] [VERIFIED: node_modules/next/dist/docs/01-app/02-guides/authentication.md:1507-1509] [VERIFIED: node_modules/next/dist/docs/01-app/02-guides/self-hosting.md:95-101]
- **Одинаковая реакция на выход и сбой БД.** Просроченная сессия возвращает к входу, недоступность сервера даёт «Обновить» для уже открытого интерфейса. Настроить конечные тайм-ауты подключения и запроса, проверить состояние после восстановления. [VERIFIED: design.md:305-311] [CITED: https://node-postgres.com/apis/pool]
- **Подтверждение при неготовой почте.** Протестировать реальное получение двух разных писем в локальном inbox, корректный origin ссылки и повтор после недоставки. Необработанное исключение доставки не должно выдавать ложное подтверждение регистрации. [CITED: https://better-auth.com/docs/concepts/email] [CITED: https://mailpit.axllent.org/docs/api-v1/]
- **Изменение пароля оставляет активную сессию.** Убедиться, что ревокация и обновление пароля транзакционны и возврат из cookie cache не скрывает результат. Повтор подтверждения почты проверять отдельно от однократного потребления reset-токена. [CITED: https://better-auth.com/docs/reference/options] [CITED: https://better-auth.com/docs/concepts/session-management] [CITED: https://github.com/better-auth/better-auth/blob/v1.7.28/packages/better-auth/src/api/routes/password.ts]
- **Загрязнение dev-данных из тестов.** Использовать отдельную локальную PostgreSQL DB и отдельные реквизиты / volume. Проверить, что runner отказывает при совпадении DSN или имени dev DB и работает только с разрешённой локальной тестовой целью. Применять ровно те же SQL-миграции, использовать уникальные синтетические адреса и проверять готовность PostgreSQL перед миграцией. [VERIFIED: .planning/TEST-PLAN.md:24-31] [CITED: https://docs.docker.com/compose/how-tos/startup-order/]
- **Конфигурация с секретами.** `.gitignore` уже содержит `.env*` и `.envrc`. Если план добавляет отслеживаемый пример env, ему нужно явное исключение без значений секретов. Next.js резервирует `NEXT_PUBLIC_` для значений, передаваемых клиенту. [VERIFIED: .gitignore:36-38] [CITED: https://nextjs.org/docs/app/guides/environment-variables]

## Code Examples

Основа подключения из документации и декларации закреплённого адаптера. `authSchema` обозначает будущую проверенную схему проекта. [CITED: https://better-auth.com/docs/adapters/drizzle] [VERIFIED: опубликованный архив @better-auth/drizzle-adapter@1.7.28, package/dist/index.d.mts:6-41]

```ts
const database = drizzleAdapter(db, {
  provider: "pg",
  schema: authSchema,
  transaction: true,
})
```

Шаблон idempotent bootstrap. Имена `profiles`, `candidateId` и `verifiedAuthUserId` обозначают будущие компоненты. Если `returning` пуст, следующий запрос читает сохранённый профиль по тому же уникальному FK. [CITED: https://orm.drizzle.team/docs/insert] [CITED: https://www.postgresql.org/docs/17/sql-insert.html]

```ts
const [created] = await db
  .insert(profiles)
  .values({ id: candidateId, authUserId: verifiedAuthUserId })
  .onConflictDoNothing({ target: profiles.authUserId })
  .returning({ id: profiles.id })
```

## Environment Availability

| Зависимость | Состояние на исследовании | Действие в плане |
|---|---|---|
| pnpm и Node | `pnpm -v` → `12.21.0`, `node -v` → `v26.13.0`. [VERIFIED: вывод локальных команд] | Проверка совместимости под Node 24 LTS отдельным запуском. |
| Docker CLI и Compose | Клиент `29.7.2`, Compose `v5.4.0`. `docker version` в текущем контексте: `connect: no such file or directory`. [VERIFIED: вывод локальных команд] | До интеграционных тестов подтвердить работающий Docker daemon и корректный контекст. |
| PostgreSQL и Mailpit | Прогон контейнеров не проводился. `command -v psql` завершилась без пути. [VERIFIED: вывод локальных команд] | Запуск Compose и проверка готовности в фазе исполнения. Для `psql` нужен только клиент внутри образа PostgreSQL, если CLI вообще потребуется. |
| Timeweb и SMTP | Публично документированы Node 24 и PostgreSQL 17. Реальное окружение и почтовая конфигурация не проверялись. [CITED: https://timeweb.cloud/docs/apps/faq] [CITED: https://timeweb.cloud/services/dbaas] | Подтверждение настроек, TLS и доставка на этапе подготовки к сдаче. |

## Validation Architecture

| Свойство | Значение |
|---|---|
| Фреймворк | Существующий `node:test`, образец `import test from "node:test"`, `import assert from "node:assert/strict"`. Запуск package script ровно `"test": "node --experimental-strip-types --test scripts/*.test.ts"`. [VERIFIED: scripts/notes-logic.test.ts:1-10] [VERIFIED: package.json:6-14] |
| Быстрая проверка | `pnpm test`. Новые чистые unit-тесты следуют текущему шаблону, используют относительные импорты и type-only импорты. [VERIFIED: package.json:6-14] [CITED: https://nodejs.org/docs/latest-v24.x/api/typescript.html] |
| Интеграционный прогон | Предлагаемая отдельная команда `pnpm test:phase2` на Node 24 с подключением к запущенному тестовому экземпляру Next.js, отдельной PostgreSQL и Mailpit. Node-тесты вызывают настоящие HTTP-обработчики, держат отдельные cookie для A и B, читают inbox через API и сверяют БД. Файлы интеграции располагаются вне существующего шаблона `scripts/*.test.ts`. [VERIFIED: package.json:6-14] [VERIFIED: .planning/TEST-PLAN.md:23-29] [CITED: https://mailpit.axllent.org/docs/api-v1/] |
| Порядок | Сверка среды, миграция чистой тестовой БД и повтор миграции, быстрые тесты, интеграционные проверки, минимальный typecheck/lint по затронутому коду, браузерная приёмка. Время каждого прогона зафиксировать после появления тестов. [VERIFIED: AGENTS.md:18-27] [CITED: https://orm.drizzle.team/docs/drizzle-kit-migrate] |

| ID | Проверка | Тип и команда |
|---|---|---|
| WEB-01 | Открыть уже загруженный интерфейс на телефоне и компьютере, отключить связь с тестовой БД/сервером, возобновить её, сделать «Обновить» и получить настоящие данные. | Ручной браузерный + HTTP smoke. [VERIFIED: .planning/TEST-PLAN.md:35-37,86-87] |
| ACC-01 | Новый адрес регистрируется без seed. До подтверждения вход закрыт, затем вход и выход успешны. Неизвестный адрес и неверный пароль дают одинаковое сообщение. Браузерные JSON без сырого токена сессии, пароля и хеша. | `pnpm test:phase2` + сценарий куратора. [VERIFIED: .planning/TEST-PLAN.md:37-41,79-83] |
| ACC-03 | A и B без пары создают собственные заметки. Проверить уникальность профиля с повтором и параллельной инициализацией. | `pnpm test:phase2`. [VERIFIED: .planning/TEST-PLAN.md:39-41] [CITED: https://www.postgresql.org/docs/17/sql-insert.html] |
| ACC-04 | Получить оба письма в Mailpit, проверить просроченные ссылки, повтор сброса, вход новым паролем, отказ старому и старой сессии. Сверить отсутствие открытого пароля/идентификатора reset в хранилище и сохранность заметки. | `pnpm test:phase2` + ручной клик в Mailpit. [VERIFIED: .planning/TEST-PLAN.md:38-41,79-83] [CITED: https://better-auth.com/docs/reference/options] |
| NOTE-01 | Ссылка допустима или пуста, отклонённые данные и внешний origin ничего не записывают. Проверить публичный код ошибки с сохранённым вводом и отсутствие нового success-состояния при сбое. | `pnpm test`, `pnpm test:phase2` + браузерный сценарий. [VERIFIED: .planning/TEST-PLAN.md:44-45,82-86] [VERIFIED: design.md:305-311] |
| NOTE-02 | У A есть список и прямое чтение своей записи. B видит только свои, гость без доступа. Сравнить нейтральный ответ на чужой/отсутствующий ID, никакой чужой метки в ответе и кэше, приватная карточка только в «Моём». | `pnpm test:phase2` + две браузерные сессии. [VERIFIED: .planning/TEST-PLAN.md:44-45,79-83] |
| NOTE-06 | Перезагрузка, выход, новый вход и новое чтение из PostgreSQL дают тот же ID и содержимое. Новый аккаунт видит пустое состояние. | `pnpm test:phase2` + браузерный сценарий. [VERIFIED: .planning/TEST-PLAN.md:49] [VERIFIED: .planning/phases/02-akkaunt-i-pervaya-lichnaya-zametka/02-CONTEXT.md:7-11] |
| MIG-01 | На тестовом аккаунте сменить идентификатор входа через контролируемую фикстуру, получить новую сессию и сверить ID профиля и реальной заметки. Синтетический контракт пары дополнить проверкой неизменности пространства и членства. | `pnpm test:phase2`, ревью схемы, обязательный повтор на реальных связях фазы 3. [VERIFIED: .planning/TEST-PLAN.md:64-65] [VERIFIED: .planning/ROADMAP.md:54-73] |
| MIG-02 | На двух синтетических профилях связать дополнительную идентичность с существующим пользователем, проверить доступ автора и отказ постороннему. Фикстура добавляет способ входа без UI миграции. В фазе 3 повторить с реальной таблицей общего пространства, членством и совместной заметкой. | `pnpm test:phase2` и ревью контракта. [VERIFIED: .planning/TEST-PLAN.md:64-65] [VERIFIED: .planning/REQUIREMENTS.md:72-75] |

**Wave 0** — подготовить миграции, проверку уникального локального тестового DSN, готовность БД, малые синтетические фикстуры, helper HTTP cookie и чтение Mailpit по получателю и теме. Для сбоя записи использовать управляемую тестовую зависимость или локальный останов БД с защищённым тестовым сценарием, затем проверить число записей и восстановление чтения. [VERIFIED: .planning/TEST-PLAN.md:24-31,82-89] [CITED: https://mailpit.axllent.org/docs/api-v1/]

## Security Domain

В настройках проекта указано `"security_enforcement": true` и `"security_asvs_level": 1`. Использовать номера ASVS 5.0.0 из первоисточника. Масштаб фазы 6 следует существующей трассировке SEC-01/02. [VERIFIED: .planning/config.json:48-51] [VERIFIED: .planning/ROADMAP.md:102-109] [CITED: https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en]

| ASVS | Применение в фазе 2 |
|---|---|
| V1 Encoding and Sanitization, V2 Validation and Business Logic | Узкий DTO, проверки типов и схем ссылок, безопасный текст, параметризованные запросы и конечные размеры. [CITED: https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en] [CITED: https://node-postgres.com/features/queries] |
| V3 Web Frontend Security | Контроль origin для мутаций, настройки cookie и отсутствие клиентского кеширования приватных ответов. [CITED: https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en] [CITED: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html] |
| V6 Authentication, V7 Session Management | Подтверждённая почта, neutral login, сброс с отзывом, Secure cookie для HTTPS и HttpOnly cookie с проверкой сессии на сервере. [CITED: https://better-auth.com/docs/authentication/email-password] [CITED: https://better-auth.com/docs/concepts/session-management] |
| V8 Authorization | Автор определяется по проверенной сессии, запросы независимо ограничены по владельцу и видимости, отказ единого формата. [VERIFIED: .planning/TEST-PLAN.md:79-83] [CITED: https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en] |
| V11 Cryptography, V12 Secure Communication, V14 Data Protection, V16 Security Logging and Error Handling | Хеширование штатной библиотекой, TLS в публичной среде, минимальные DTO и безопасные публичные сообщения. [CITED: https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en] [CITED: https://nodemailer.com/smtp] |

| Угроза | Контроль |
|---|---|
| Чтение чужой записи или кеш другой сессии | Сессия и scoped SQL, private no-store, синтетическая метка отсутствует у другого пользователя. [VERIFIED: .planning/TEST-PLAN.md:79-83] |
| Запись с чужого origin, подмена автора | Same-origin POST, allowlist полей, автор и приватность определяются сервером, без CORS для публичных страниц этого сценария. [VERIFIED: .planning/TEST-PLAN.md:83-85] [CITED: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html] |
| Раскрытие пароля, session token, reset URL или внутренних SQL-деталей | Проверить JSON, логи и редиректы. Фиксированный callback, SSR/route не передают внутренние объекты, вывод ошибок через безопасный код. [VERIFIED: design.md:305-311] [CITED: https://better-auth.com/docs/concepts/email] |
| Недоступность БД или слишком частая операция | Проверить ограниченное ожидание, восстановление и отсутствие ложного успеха. Использовать встроенные защиты Better Auth, а итоговые лимиты, независимый аудит и облачную проверку закрыть в фазе 6. [CITED: https://better-auth.com/docs/reference/options#ratelimit] [VERIFIED: .planning/ROADMAP.md:102-109] [VERIFIED: .planning/TEST-PLAN.md:84-91] |

## Assumptions Log

| ID | Что ещё проверить | Риск при расхождении |
|---|---|---|
| A1 | [ASSUMED] Совместная работа точных пакетов на Node 24, включая типы Nodemailer, поддержку транзакции адаптера, esbuild при запуске Kit и загрузку SMTP. Требуется smoke с реально установленными версиями. | Несовпадение peer-метаданных с работой рантайма или разрешением типов. |
| A2 | [ASSUMED] Compose-образы и выбранные локальные порты доступны в целевой среде. Требуется запуск из утверждённого плана. | Интеграция и письма не стартуют при неготовом daemon или занятых портах. |

## Open Questions

- **RESOLVED** — в фазе 2 локальные PostgreSQL и Mailpit. Фаза 6 проверяет фактическую конфигурацию Timeweb, облачную базу и доставку почты с публичного домена.
- **RESOLVED** — фаза 2 проверяет идентичности на реальных профилях и синтетическом контракте пары. Фаза 3 повторяет проверку на реальном пространстве, членстве и общей заметке. При изменении ID или прав модель исправляется до завершения фазы 3.

## Sources and Metadata

- Первичные источники для API и версий — установленные guides Next.js, официальные документации и immutable релизы, манифесты и данные аттестаций npm. GSD `research-plan` предложил Context7 для docs, инструменты Context7 и `ctx7` недоступны, использованы страницы издателей и встроенный поиск. `classify-confidence` для проверенного `websearch` вернул `MEDIUM`. [CITED: https://better-auth.com/docs/integrations/next] [CITED: https://orm.drizzle.team/docs/drizzle-kit-migrate] [CITED: https://www.postgresql.org/support/versioning/] [CITED: https://mailpit.axllent.org/docs/install/docker/]
- Версии и точные API подтверждены чтением. Варианты размещения компонентов даны как предложения плана. Версии, advisory и готовность среды проверить перед установкой. Исследование не запускало установку, сборку, тесты, контейнеры, миграции или деплой.
