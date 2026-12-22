# Проекты: выпуски и закреплённые сцены

> Перенесено из CLAUDE.md без изменений. Держите в актуальном состоянии при правках этой области.

## Списки проектов и черновиков Rust

Rust API возвращает проекты и черновики сцен в контейнере `{items}`. Клиентская нормализация
списка проектов сохраняет права `view`, `operate`, `edit` и `level` из каждого проекта. Из списка
черновиков для выбора схемы берутся `id` и `name`. Включение Rust-маршрутов в BFF выполняется отдельно.

## Выпуски Rust

Сервер передаёт флаг Rust в SessionUserBootstrap. Редактор читает список и подробности через
`/api/editor/projects/{id}/releases[/{releaseNo}]`. Создание использует POST с комментарием после
сохранения открытого черновика под общей блокировкой. При 422 показываются все issues, при 200
с unchanged и 201 показываются warnings. История доступна с view или edit.

GET и PUT `/runtime` и PUT `/runtime/prod` возвращают inOperation и необязательный prodReleaseNo.
Перед записью редактор повторно читает состояние после подтверждения. При расхождении отменяет
действие. Проверка не атомарна, контракт не содержит условной записи. Изменения требуют edit.
BFF проверяет источник запроса и передаёт releaseNo для Rust. В Java остаётся versionNo.

## Project releases: the monitor shows prod, the editor edits the draft

Contract: `docs/contract/2026-09-29-project-release-contract.md` (backend: `ProjectReleaseController`,
`ProjectRuntimeController`, runtime `ProjectScenesController`, `TreeChangedMessage`). A release is an
immutable snapshot of the whole project; runtime executes the **prod** release and the monitor must
draw exactly it, not the editor's draft.

- **«Выпустить» needs a comment** (`ReleasesModal`, #18 п. 5): the button and Enter stay disabled
  while the comment is empty. Releases are told apart and picked for prod by it.

- **`sceneSource` in the store** (`"draft" | "release"`) decides where `loadSceneList`/`loadScene`
  read from. `MonitorClient` sets `release` on mount and `draft` on unmount. It is a flag rather than
  separate monitor actions because the monitor also opens scenes from scripts
  (`openSceneFromScript`) and tabs — any path without the flag would show the draft.
- **Switching source stashes the editor document** (`draftStash`: scene, list, elements, dirty flag,
  `sceneVersion`, saved snapshot) and restores it on the way back if the project is unchanged. Without
  it, entering the monitor would wipe unsaved work, and returning would leave the release in the
  editor for the next save to write over the draft. `hasUnsavedWork` reads the stash while in the
  monitor.
- **The scene cache keys by source** (`release:…` vs `draft:…`). Release entries carry
  `releaseVersion` (header `X-Release-Version`), have `version: null` (the monitor never saves) and
  are never revalidated — they are dropped wholesale by `dropReleaseScenes` on `TREE_CHANGED`.
- **`TREE_CHANGED`** (and a different `versionNo` on a new session after a reconnect) →
  `reloadRelease`: re-read the list, reopen the current scene or the first one. The `SNAPSHOT` that
  follows goes through the usual path; the new `elements` rebuild the binding index.
- Release responses: 409 marks the release unavailable (`releaseUnavailable`). The canvas explains
  whether a working release is missing or the project is out of operation when those flags are
  known. Otherwise it reports that the schemes are unavailable. Runtime routing details stay off
  the canvas (#27 p. 6). A 404 on a scene shows a toast and keeps the current scheme. The BFF must forward
  `X-Release-Version` (`passThroughRelease`) — `passThrough` drops headers.
- Editor: «Выпуски» (`ReleasesModal`, from the project picker in the editor header and `ToolsPanel`) — release the **saved**
  draft (unsaved work is offered to be saved first; `unchanged: true` = nothing changed since the last
  release), list them (the generic versions API with doc type `projects`), make one prod. Enabling
  operation without prod answers 409 `no_prod_release`; the store offers to release, make prod and
  retry. Project restore (`restore/{n}`) is not supported by the backend and never called.

## Pinned scenes are a project setting

Contract: `docs/contract/2026-09-30-project-image-contract.md` (accepted by the backend as is).
Pinned tabs live in the project's `image` as `pinnedScenes: {v: 1, ids, recipesIndex}`, shared by
every user of the project. The image is **read from the project list only**
(`GET /api/editor/components/projects` returns `image` per project, always present, `null` when
empty) and **written** with `PUT /api/editor/projects/{id}/image` — an opaque JSON, no document
versions, no release (`src/core/project/settings/projectSettingsApi.ts`). The backend keeps it in its own
column (`editor.project_runtime.image`), not in the project's states, so it is **not** in
`GET /components/{projectId}` nor in a release tree. Limit: 16 KB serialized (400 above that).

- **Only the editor changes them** (`usePinnedScenesStore` bails unless `sceneSource === "draft"`);
  the monitor renders `SceneTabs editable={false}` and has no pin button.
- **localStorage is a cache and a fallback**: `hydrate` shows the cache instantly, then adopts the
  server list; a project list without the `image` field, or 404/405/501 on the write, means the
  backend is not updated yet — `supported: false` and everything
  stays local, as before. When the server has no `pinnedScenes` yet, the first engineer to open the
  project in the editor uploads their local pins.
- A write re-reads the image and merges only its own key (`saveProjectSetting`); a failed write
  rolls the tabs back. `hydrate` also runs on `visibilitychange` so a colleague's change shows up
  without a reload. A pinned id missing from `sceneList` (deleted, or not in the prod release) is
  simply not shown.

## Автоматизация и данные проекта

«Автоматизация» и «Данные проекта» используют общий список проектов с правом просмотра
или правки черновика. При входе восстанавливается последний доступный проект. Если сохранённого
выбора нет и доступен ровно один проект, он открывается сразу.

В дереве тегов «Автоматизации» автоматически загружаются базы из адресов входов и выходов
сохранённых задач. Ручной выбор баз остаётся доступен. Автоматическое дерево не меняет
выбор в разделе «База каналов».

На узком экране вкладки «Данных проекта» и кнопки действий находятся на разных строках.

В шапке «Данных проекта» номер версии подписан по документу. У переменных версия набора
автоматизации, у таблиц и их истории версия таблиц. После сохранения или восстановления
таблиц браузер показывает «Не применено» для текущего пользователя и проекта. Отметка
сохраняется при возвращении в раздел и после ошибки применения. При подтверждении запроса
на применение она исчезает. Для неисполняемого проекта таблицы подхватятся при запуске.

В истории автоматизации и таблиц видимые строки подгружают снимки соседних версий для
краткой сводки. Те же снимки используются при открытии подробностей.

## Назначение экземпляра runtime на Rust

Страница `/admin/runtime` доступна только администратору в режиме Rust.
BFF передаёт разрешённые операции `/api/runtime/instances` в `/api/v1/runtime/instances` через Rust gateway.
Права проверяет сервис. Адрес экземпляра хранится как поле реестра, браузер и BFF не обращаются к нему напрямую.
Назначение не меняет prod-выпуск или флаг эксплуатации. Для запуска нужны все три условия.
После успешной записи клиент заново запрашивает реестр. При `409 paths_uncovered` он показывает пути из `uncoveredPaths`.

[Контракт монитора, раздел 2](https://github.com/Bidway/scada-backend-rust/blob/main/crates/contracts/docs/contract-7-monitor.md)

## Префикс адресов Rust

В настройках проекта поле «Префикс адресов» сохраняется как `document.addressPrefix`
без фигурных скобок. Для относительных адресов ПЛК к выбранной ветке добавляется имя
свойства через точку. Варианты приходят через GET `/api/auth/admin/projects/{id}/branches`.
При отказе в доступе текущий префикс сохраняется. Назначить ветку может администратор.
Остальные настройки редактируются в JSON. «Не задан» убирает поле из документа.

При отказе выпуска с `address_prefix_missing` откройте настройки из отчёта, выберите
ветку, сохраните документ и повторите выпуск вручную. При ошибке проверки ветки обновите
список. Если права ещё не загружены, повторите сохранение позже.

Во вкладках JSON и «Скрипты» используется один черновик. Префикс выбирается отдельно
и добавляется только при сохранении настроек. Правка любого из трёх значений включает
сохранение и блокирует историю до сохранения или отмены. Если сервер ответил конфликтом,
сохраняются и правки скриптов, и выбранная ветка. Перед перезаписью сравните версию сервера,
перенесите нужные изменения и отдельно проверьте выбранный префикс.

## История настроек Rust

BFF `/api/editor/history/settings/{id}` использует id проекта и пути `/editor/projects/{id}/settings` с суффиксами `/versions`, `/versions/{versionNo}`, `/at` и `/versions/{versionNo}/restore`. Пагинация использует `beforeVersion`, время передаётся в UTC.

Просмотр не меняет черновик. Перед восстановлением повторно проверяются права редактирования, контекст проекта и номер открытой версии. Между чтением и POST возможна конкурентная запись, так как restore не принимает basedOnVersion. Сервер не перепроверяет старый addressPrefix. При неоднозначном ответе клиент не повторяет POST автоматически.
