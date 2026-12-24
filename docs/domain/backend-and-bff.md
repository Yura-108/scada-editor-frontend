# Backend, BFF и соединения браузера

> Перенесено из CLAUDE.md без изменений. Держите в актуальном состоянии при правках этой области.

[Аудит кандидата №141](rust-api-audit-45.md) сопоставляет объединённую сборку с контрактами 1.28.0 и описывает проверки изоляции от Java.

[Аудит блока 36](rust-api-audit-36.md) сопоставляет dev-rust, пять веток PR и изменения контрактов до 1.26.0.

[Аудит Rust API от 16 декабря 2026 года](rust-api-audit.md) сравнивает базовую ветку и сборку №89–106. В отчёте приведены команды проверки маршрутов и список оставшихся доработок.

## Контракты Rust-бэкенда

Типы, константы и объявления API скриптов версии `1.31.0` находятся в `src/shared/contracts/rust/`.
Источник — [папка `ts/` в коммите `a08b6ed0`](https://github.com/Bidway/scada-backend-rust/tree/a08b6ed0a54e9a11416052a3c6d8b07ac9dcda6c/crates/contracts/ts).
При обновлении замените папку целиком и сверьтесь с [журналом изменений контрактов](https://github.com/Bidway/scada-backend-rust/tree/main/crates/contracts/docs).
Файлы генерируются на стороне бэкенда и копируются без форматирования.

Контракты 1.29–1.31 добавляют уведомления редактора по `/ws/editor`, группы шаблонов и
необязательную область `canvas.monitorView` для схемы и её экземпляров в выпуске.
Форматы описаны в [модели](https://github.com/Bidway/scada-backend-rust/blob/a08b6ed0a54e9a11416052a3c6d8b07ac9dcda6c/crates/contracts/docs/contract-2-model.md)
и [API редактора](https://github.com/Bidway/scada-backend-rust/blob/a08b6ed0a54e9a11416052a3c6d8b07ac9dcda6c/crates/contracts/docs/contract-6-editor.md).
Обновление сгенерированных типов само по себе не включает эти возможности в интерфейсе.

Для создания и сохранения схемы и ручного сохранения настроек показываем все поля ответа `400 validation_failed`. В ответе `200` поле `warnings` относится к принятой версии сцены. Новый ответ заменяет список целиком. В настройках проекта доступно только ручное сохранение. Адрес внутреннего тега без устройства включает префикс проекта. Монитор использует адреса выпуска, скрипты сохраняют обращение `project.X`.

Для 403 с причиной `no_project_access` у выпуска, эксплуатации и настроек показываем
отказ в доступе, даже если проект не существует. Для 413 берём предел из `limitBytes`.
При локальном отказе BFF передаёт тот же формат ошибки и предел из контракта.

При 503 с причиной `dependency_unavailable` учитываем `Retry-After` и `retryAfterSeconds`.
Если значения расходятся, ждём дольше из двух указанных сроков. GET редактора и базы каналов
повторяется один раз при паузе до 5 секунд в пределах исходного таймаута. При более долгой
паузе или повторном отказе показываем время ожидания. Запись автоматически не повторяем.

Для новых логинов, имён модели и сегментов базы каналов действует проверка
`rustNameError` по контрактам 2, 4 и 5 версии 1.26.0. Сверяем исходное значение до
обрезки пробелов с правилами `is_invisible` из `crates/contracts/src/auth.rs`.
Включены заполнители хангыля, пустой знак Брайля и селекторы вариантов, в том числе
U+FE0F после эмодзи. При входе логин существующей учётной записи передаётся как есть.

### Авторизация на Rust-стенде

Задайте серверную переменную `RUST_GATEWAY_URL` с адресом Rust gateway без `/api/v1`. Используйте отдельное
имя хоста для фронтенда Rust. Без этой переменной фронтенд использует Java.

Вход, выход, обновление, профиль и выдача одноразового билета идут через BFF в `/api/v1/auth/*`.
В браузерном API профиль доступен через `GET /api/auth/me`, билет — через `POST /api/auth/ws-ticket`.
Для защищённых страниц BFF проверяет сеанс и загружает пользователя через `/auth/me`. Со страницы
клиент получает логин и флаг администратора. Проектные права доступны в ответе профиля.

Непрозрачные токены хранятся в `rust_access_token` и `rust_refresh_token`. Cookie
`rust_access_expires_at` содержит только срок для упреждающего refresh. Все три cookie имеют
`HttpOnly`, `Path=/`, `SameSite=Lax` и `Secure` под HTTPS. Параллельные обновления одной пары
делят результат. После `401 token_expired` BFF обновляет пару и повторяет запрос один раз.
На отказ обновления или отзыв сессии BFF очищает cookie. При сбое связи защищённые страницы
возвращают 503, сохраняя сеанс. Со страницы `/login` пользователь перенаправляется только после
подтверждения сеанса через `/auth/me`. При недоступном шлюзе форма входа остаётся доступной,
а cookie сохраняются до восстановления связи.

В Rust-режиме `GET /api/editor/projects` читает проекты через `/api/v1/editor/projects`,
а `GET /api/editor/scene?project_id={id}` читает черновики сцен через
`/api/v1/editor/projects/{id}/scenes`. BFF передаёт поля прав проекта, статус и тело ответа
шлюза, включая `application/problem+json`.
`GET /api/editor/scene/{id}?project_id={projectId}` проверяет принадлежность схемы проекту
по списку редактора и возвращает документ вместе с номером версии. Для экземпляров читаются
только закреплённые версии шаблонов. Остальные маршруты Java-редактора отвечают 501.
`PUT /api/editor/scene/{id}?project_id={projectId}` передаёт документ, базовую версию и вид
сохранения в Rust gateway. Редактор открывает запись координат фигур для пользователей с правом
правки. История черновика проходит через `GET /api/editor/history/scenes/{id}/versions`
и `GET /api/editor/history/scenes/{id}/versions/{versionNo}` с `project_id`. BFF проверяет
принадлежность схемы проекту и передаёт запрос в соответствующий `/api/v1/editor/scenes/{id}/versions`.

Редактор Rust не подключает STOMP и не загружает палитру Java. До выбора схемы режим
определяет сервер по `RUST_GATEWAY_URL`. Сохранённая вкладка рецептов игнорируется.
Для списка проектов Rust редактор не запрашивает флаг эксплуатации каждого проекта.
Уровни процедур и автоматизация недоступны. Прямой адрес `/automation` открывает
пояснение без запуска клиента Java.

### База каналов Rust

BFF сохраняет адреса фронтенда `/api/device/*`, `/api/lock`, `/api/unlock` и `/api/logs`
и обращается к `/api/v1/channel/*`. Прямые дети площадки и поддеревья проектов
загружаются с разной глубиной. Параметры передаются одним PATCH. Блокировки
рекомендательные и действуют до 300 секунд. При отказе удалить узел с потомками
фронтенд предлагает отдельно подтвердить каскадное удаление.

При правке «Периода» или «Типа опроса» Rust проверяет итоговые значения узла.
В режиме «Каждый цикл» (1) период игнорируется. Иначе допустимы пустое значение
или целое число от 100 до 86 400 000 мс. Если изменён только тип, ошибка периода
показывается у типа. Для ответа PATCH путь `items[i].value` относится к порядку
отправки изменений, для POST ошибка `value` остаётся в окне создания параметра.

До отправки Rust-форма проверяет сумму размеров файлов. BFF проверяет весь запрос, включая поля формы.
Импорт передаёт исходный multipart с файлами `file`, `io`, `objects` в пределах 32 МиБ.
Экспорт YAML идёт текстом. Перепубликация настроек тегов ставится в очередь со статусом
202. Журнал использует время RFC 3339, а перед отменой пачки фронтенд запрашивает её
состав целиком. Успешный HTTP-ответ одиночной отмены может содержать неотменённые записи.

### Таблицы данных Rust

На странице /data сервер выбирает вариант раздела по RUST_GATEWAY_URL.
GET и POST /api/editor/rust/data/{projectId} работают с /api/v1/editor/projects/{projectId}/data-tables.
Для GET, PUT и DELETE по /api/editor/rust/data/{projectId}/{tableId} BFF проверяет принадлежность
таблицы проекту и обращается к /api/v1/editor/data-tables/{tableId} с Rust-сессией.
POST принимает сам документ и возвращает Location в адресах BFF. PUT передаёт SaveRequest
с saveKind manual. DELETE требует basedOnVersion в строке запроса. При конфликте повторной записи нет.
История доступна по /api/editor/history/data-tables/{tableId} с обязательным project_id.
BFF проверяет принадлежность таблицы проекту и передаёт запрос к документу с суффиксом
/versions, /versions/{versionNo}, /at или /versions/{versionNo}/restore. Список листается
через beforeVersion. Для запроса на дату клиент переводит местное время в UTC.
Перед восстановлением клиент повторно читает текущую версию и проверяет право правки.
POST не принимает basedOnVersion, поэтому между проверкой и восстановлением возможна
конкурентная запись. После успешного POST клиент принимает новую версию restore
с ожидаемым restoredFrom и обновляет список таблиц без повторной отправки команды.

Для таблиц действуют контракты 2 (§11) и 6 (§4а) версии 1.26.0.

## Backend & data flow

This is a **frontend + BFF**, not a standalone app. Everything under `src/app/api/**/route.ts` is a thin proxy to a separate (Java/Spring) backend:

- `BACKEND_URL_EDITOR` (default `http://localhost:8080`) — editor/scene/component APIs.
- `BACKEND_URL` — device/channel APIs.
- Auth: `protectedRoute` (`src/server/auth/protected.ts`) reads the `access_token` httpOnly cookie and forwards it as `Authorization: Bearer …`. Wrap every backend-touching route with it.
- The cookie's `Secure` flag follows the **request's protocol** (`isHttpsRequest` in `src/server/auth/setTokenCookies.ts`, honours `x-forwarded-proto`), never `NODE_ENV`: the stand and the Docker package are production builds served over http, where a `Secure` cookie is silently dropped for anything but `localhost`. Login and logout must set the same attributes, or the logout cannot overwrite it.

- **Защитные заголовки (#20, п. 2).** `next.config.ts` задаёт базовые заголовки страниц, API и отдельную CSP воркера. `src/proxy.ts` отдаёт обязательную CSP для HTML-страниц со случайным nonce на каждый запрос. Next.js использует nonce в серверном рендеринге, а `next-themes` получает его из корневого layout. HTML с nonce должен доходить до браузера с тем же CSP-заголовком, поэтому обратный прокси сохраняет `Host`, передаёт схему подключения и передаёт CSP без подмены и отключает кэширование HTML с nonce. `connect-src` разрешает текущий origin и адреса gateway из того же источника, что и клиентские подключения. При наличии `CSP_REPORT_URL` (HTTPS-адрес утверждённого сборщика отчётов) фронтенд объявляет `Reporting-Endpoints`, `report-to` и `report-uri`. Учитывайте, что браузерные отчёты могут содержать адрес документа. Без настройки сборщика CSP продолжает действовать.
- **Path params never reach the backend URL raw.** Next decodes `%2F` and `..` in route params, so a raw `${id}` lets a request walk to another backend path with the user's token. Numbers go through `parseId`, strings (channel node keys `BN1.…`, UUIDs, site/project) through `parsePathSegment` (`src/server/proxy/editorHistoryProxy.ts`: rejects `.`/`..`, `/`, `\`, `?`, `#`, control chars, then `encodeURIComponent`); a bad one is a 400 via `badPath` (#20 p. 3).
- **Times without a zone are UTC.** The channel log (`createdAt`, `undoneAt`), version history and releases (`created_at`) come as `LocalDateTime` with no offset — the backend runs in Docker, UTC. Read them with `parseServerTime` and send `from`/`to`/`at` with `toServerTime` (`src/shared/lib/serverTime.ts`); `new Date(s)` reads them as local time and shifts by the zone offset (#17, #21). The runtime action journal carries `Z` and is read as is. Contract for zoned times: `docs/contract/2026-11-04-server-time-zone-contract.md`.

## Sessions: access + refresh (contract `docs/contract/2026-10-28-auth-sessions-contract.md`)

- **Two httpOnly cookies, both `Path=/`**: `access_token` (`maxAge` from the JWT `exp`) and
  `refresh_token` (`maxAge` = `refreshExpiresIn`, 7 days from the last rotation). Set and cleared only
  through `setSessionCookies` / `clearSessionCookies` (`setTokenCookies.ts`), so login, refresh and
  logout always agree on attributes. The browser never sees the refresh token — not in JS, not in a body.
  A backend that returns no `refreshToken` keeps the old access-only behaviour.
- **Only the BFF refreshes** (`src/server/auth/sessionRefresh.ts`, `resolveSession`): when
  `access_token` is missing or expires within 60 s and `refresh_token` exists, both `protectedRoute`
  (on `/api/*`) and `src/proxy.ts` (page navigations) rotate the pair via `POST /api/auth/refresh`.
  `proxy.ts` writes the new cookies to the **request** too — server components of the same render
  (`getUser`) read request cookies. 401 → both cookies cleared, `protectedRoute` answers 401
  (`authInterceptor` goes to `/login`), `proxy` redirects to `/login`. An auth outage is *not* a logout:
  the old access token (if any) is used, otherwise `protectedRoute` answers 503.
- **One rotation per refresh token**: presenting a spent refresh token is treated as theft by the
  backend (the whole chain dies). `refreshSession` keeps a module-level `Map<refreshToken, Promise>`
  and shares the result for 20 s, so parallel requests and tabs get the same new pair. The backend
  also tolerates reuse within 30 s, which covers `proxy` and routes not sharing the map. Retrying a
  backend 401 on a not-yet-expired token is not implemented (optional in the contract).
- **`/login` counts as "logged in" with either cookie**; dead cookies are always cleared before
  redirecting to `/login`, otherwise the two redirects would loop.
- **Logout** (`/api/auth/logout`) sends `refresh_token` to the backend (errors swallowed) and clears
  both cookies. Already issued access tokens live until `exp`; only "end sessions" in the admin
  (`revoke-sessions`), a password change/reset or disabling the user kills them at once.
- **Login 400**: пустое или некорректное тело JSON получает «Некорректный запрос» в BFF до обращения к gateway.
- **Login 429**: 10 failed attempts per login in 15 minutes lock it until the window ends;
  `login/route.ts` turns `Retry-After` into «Слишком много неудачных попыток, повторите через N мин.».
  A login 401 always reads «Неверный логин или пароль» (the backend sends English «Invalid
  credentials»); other refusals pass the backend's message through.
- **Monitor WebSocket uses a one-time ticket**, not the JWT: `/api/runtime/sessions` fetches
  `POST /api/auth/ws-ticket` (30 s, single use, not valid for REST) and returns `{...session, ticket}`;
  `runtimeConnection` opens `wsPath?ticket=…`. A new session (and ticket) is created on every
  (re)connect. No ticket → 503, the monitor retries.
- **Editor STOMP** uses the native WebSocket at `/ws/editor/websocket` and authenticates by the
  `access_token` cookie (same host as the gateway).
  `beforeConnect` calls `POST /api/auth/refresh` (BFF, 204, cookies only) before every (re)connect,
  so a page idle longer than the token lifetime does not reconnect with an expired cookie.
- Site keys after this frontend is deployed: `JWT_EXPIRATION_MS=28800000` (auth),
  `GATEWAY_WS_QUERY_TOKEN_ENABLED=false` (gateway). Do not enable them for an older frontend.

**Browser-side connections** (monitor WebSocket, editor STOMP) go to the gateway directly, not through
the BFF: `src/shared/lib/gatewayOrigin.ts` builds the origin from the **page's hostname** + port 8080
(`NEXT_PUBLIC_GATEWAY_PORT` / `_GATEWAY_URL` / `_RUNTIME_WS_URL` only override — they are baked in at
build time and the Docker image is shared by all installs). Never hard-code `localhost` there: from
another machine it is the client itself, and the `access_token` cookie is shared by host, not port.
Call it at connect time, never at module level (SSR has no `window`).

Three product areas share the app: **editor** (`/editor`, the SCADA scheme editor — the core of this repo), **channels/devices** (`/channels`, device hierarchy + tags), **logs** (`/log`). Stores live with their area (`src/modules/<area>/model`, shared ones in `src/core/*`) — one Zustand store per area.
