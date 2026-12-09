# HTTP API

[OpenAPI 3.1](openapi.yaml) описывает маршруты, тела запросов и ответов, коды ошибок, cookie-сессию и заголовок `X-Session-View`. Файл можно открыть в [Swagger Editor](https://swagger.io/open-source/swagger-editor/). Для запросов с cookie через интерфейс Swagger UI он должен работать на origin приложения.

## CORS

CORS — механизм, через который сервер сообщает браузеру, каким другим origin разрешено читать ответы API. Браузер определяет origin по трём частям URL: протоколу, имени хоста и порту. Путь страницы или маршрута API может отличаться. [Документация MDN о CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS).

### Почему в Couples Dashboard настройка не нужна

На Timeweb страницы и маршруты `/api/*` обслуживает одно приложение Next.js за одним публичным HTTPS-адресом. Браузер загружает страницу и отправляет запросы к API на тот же адрес. Например, для страницы `https://dashboard.example/profile` вызов `fetch("/api/profile")` разрешается в `https://dashboard.example/api/profile`. Оба URL имеют origin `https://dashboard.example` с портом HTTPS по умолчанию (`443`).

| Origin страницы | URL API | Результат |
| --- | --- | --- |
| `https://dashboard.example` | `https://dashboard.example/api/profile` | Один origin |
| `https://dashboard.example` | `https://api.dashboard.example/api/profile` | Разные origin из-за поддомена |
| `http://localhost:3000` | `http://localhost:3100/api/profile` | Разные origin из-за порта |

Для запроса на тот же origin браузер может прочитать ответ без `Access-Control-Allow-Origin`. Это касается и `PATCH /api/profile` с JSON-телом и заголовком `X-Session-View`. Если перенести API на отдельный поддомен, перед таким `PATCH` браузер отправит предварительный запрос `OPTIONS` и проверит, разрешает ли сервер этот origin, метод и заголовки. В текущей схеме браузер сразу отправляет `PATCH`. [Клиент профиля](../app/profile/profile-form.tsx) · [Настройки заголовков Next.js](../next.config.ts).

### Проверки сессии и OAuth

Сервер проверяет cookie-сессию и права пользователя. Для запросов, которые меняют данные, он также сверяет заголовок `Origin` с origin из `BETTER_AUTH_URL` и отклоняет запросы с чужого origin. Это защита от CSRF. Вход через Яндекс использует переходы браузера на страницу провайдера и обратно на OAuth callback приложения. Такие переходы работают без CORS-разрешения на чтение ответа из JavaScript. [Конфигурация origin и Better Auth](../lib/server/auth.ts) · [Обработчик профиля](../app/api/profile/route.ts) · [OAuth callback](../app/api/auth/%5B...path%5D/route.ts).
