# Монитор: вид, выбор, меню, привязки, WS

> Перенесено из CLAUDE.md без изменений. Держите в актуальном состоянии при правках этой области.

Кнопка «?» в шапке открывает [справку](section-help.md) для текущего режима монитора, вкладки «Процедуры» или «Архива».

## Монитор Rust

[Контракт 7. Монитор](https://github.com/Bidway/scada-backend-rust/blob/main/crates/contracts/docs/contract-7-monitor.md)

При заданном RUST_GATEWAY_URL сервер выбирает RustMonitor. Черновик редактора остаётся в своём
сторе. Список раскрытых схем и экземпляр читаются через BFF в `/api/runtime/rust/projects/{id}`.
Роуты scenes и scene сохраняют X-Release-Version. Полный строковый sceneId передаётся в query.
При несовпадении выпуска с WebSocket схема не показывается.

Инспектор запрашивает `objects` и `component-values?componentId=…`. Идентификатор раскрытого
компонента передаётся целиком как один параметр. Список объектов проверяется по заголовку
`X-Release-Version` и полю `releaseNo`. Значения компонента и всего проекта (`values`) проверяются
по `releaseNo` и, при наличии, по тому же заголовку. Эталонный выпуск задаёт снимок WebSocket.
Для компонента показания сопоставляются с тегами по пути. При ошибке предыдущие значения скрыты.
Полный снимок читается по запросу. Пока вкладка компонента видима, опрос идёт раз в 5 секунд
до первой ошибки. Запросы отменяются при выходе из представления.

Для каждого подключения создаётся сеанс и запрашивается одноразовый билет через /api/auth/ws-ticket.
Сервер рассчитывает общий origin WebSocket для CSP и монитора. В готовом образе задайте
RUST_RUNTIME_WS_URL (см. README). Прокси заменяет входной x-scada-monitor-origin своим
значением. Браузер добавляет путь из SessionCreated. Для 409 при открытии сеанса монитор
показывает причину от runtime, в том числе отсутствие назначения экземпляру.
Клиент шлёт ping каждые 20 секунд. При обрыве открывает новый сеанс, при остановке проекта
или отзыве доступа прекращает повторы. Закрытие страницы освобождает сокет, смена проекта
дополнительно снимает сеанс через DELETE.

В rustMonitorConnection кадры snapshot и update проходят через pending и flush. При releaseChanged
старые данные удаляются. Следующий снимок запускает чтение схем и повторную подписку.
После загрузки схемы в памяти остаются только её адреса. Прямые источники и подстановки
работают независимо от привязок.

### Привязки живой схемы Rust

После flush движок rustBindings запускает включённые привязки при изменении достоверного
значения или восстановлении качества. При пустых triggers учитывает теги и reads компонента.
Во время расчёта повторные запуски объединяются до последнего снимка. Некачественное значение
не перезаписывает последнее хорошее. До первого показания для известного valueType используется
ноль типа, для неизвестного — null, качество bad. MonitorTag не передаёт default.

Воркер `/sandbox/rust.js` использует ту же CSP и lockDownWorkerScope, что и песочница Java.
Области self и project собираются по сегментам reads из выпуска, без вычисления адресов.
Последний setState выбирает кадр по имени только внутри данного экземпляра. Выбор хранится
отдельно от документа. При ошибке кадр сбрасывается, рядом с тегами появляется предупреждение.
Лимит пачки — BINDING_TIMEOUT_MS. По таймауту воркер завершается, первая привязка без ответа
отключается до повторной загрузки, оставшиеся идут в новый воркер. При смене схемы или поколения
соединения старый воркер уничтожается. В перемотке запуск отключён.

### Жесты в живой схеме Rust

На холсте действует один таймер. Если у компонента есть doubleClick, второе нажатие
за 400 мс на тот же экземпляр тем же способом отменяет click. Нажатие на другой
интерактивный компонент или смена сцены отменяет отложенный жест. Архив жесты не принимает.

Переход openScene доступен с правом просмотра. resolveSceneLink сопоставляет имя и все
пары param/value со списком SceneEntry текущего выпуска. При пропуске, повторе параметра
или неоднозначности переход отклоняется. Для подписки и запоминания выбора useRustNavigation
использует готовый id экземпляра, как при выборе из списка. Права на action и menu
проверяются отдельно.

### Скрипты нажатия Rust

Жест script выполняется в том же воркере, что привязки. При распознавании жеста
сохраняются текущие значения и качество чтений. Запрос ждёт конца текущей пачки.
Время исполнения ограничено CLICK_TIMEOUT_MS (1 с). При таймауте воркер завершается,
ожидающие привязки продолжаются в новом. При смене схемы воркер уничтожается.
Новый жест отменяет применение результата предыдущего, параллельный запуск отклоняется.

За запуск допустим один запрос или ни одного. Скрипту доступны только чтения.
Страница проверяет результат по схеме и текущему выпуску. openScene использует обычный
переход. runAction и пункты showMenu (до MENU_ITEMS_MAX) ищут действие по имени только
в нажатом компоненте, в том числе вне inMenu. Типы и пределы фиксированных значений
проверяются до показа формы. Недостающие аргументы вводит оператор, отправка возможна
только после проверки прав и подтверждения. Проверку литералов выполняет выпуск.

### Действия и запись в Rust

Компоненты публикуют действия в меню (`inMenu`) и жестах `action` или `menu`. Клиент передаёт
готовый `MonitorAction.id` и типизированные аргументы кадром `action` текущего WebSocket.
Канал принимает один ожидающий запрос, сопоставляет `actionResult` по `requestId` и сбрасывает
ожидание при смене выпуска или разрыве соединения. Скрипт действия выполняет runtime.
Повтора команды при переподключении нет.

С версии 1.22 Rust не принимает явный `null` в полях клиентских кадров. Перед отправкой
проверяются типы, идентификаторы, размер аргументов в UTF-8 и число дополнительных тегов.
Адреса загруженной схемы используются как локальный фильтр и не расходуют лимит дополнительных
тегов. Ошибка до отправки не запускает ожидание команды. Во входящих данных `value: null`
остаётся допустимым значением тега. Повреждённый снимок не активирует подписку.

Редактор Rust сохраняет размеры меню в `Component.monitorMenu` корня или вложенного
компонента. Для предпросмотра и `RustClickMenu` применяется общий расчёт
`rustMonitorMenuStyles`. Заданная высота — минимум для действий и пункта «Опции».
Если подпись не помещается, высота увеличивается. Ширину ограничивает окно браузера.
При повторном сохранении после конфликта размеры сравниваются по полям. Несовместимые
правки одного размера останавливают запись, а сброс последнего поля удаляет `monitorMenu`.

На живой схеме правый клик открывает меню верхнего компонента в пределах его place.
Учитываются масштаб, вложенность, поворот и порядок слоёв. Настройки monitorMenu задают
размеры. Жест menu открывает то же меню. В нём видны действия inMenu и «Опции» при наличии
доступных для записи тегов. Скриптовое showMenu сохраняет свой список без добавления «Опций».
Через «Действия» можно выбрать экземпляр по имени и id с клавиатуры или на сенсорной панели.
Запись использует пути раскрытого компонента текущего выпуска. Оператор выбирает теги,
вводит значения и проверяет пути перед отдельным подтверждением «Записать».

В «Опциях» инспектор запрашивает раскрытую схему объекта для проверки `operatorLevel`.
Для тегов ПЛК нужен уровень 9. Уровень пользователя берётся из `Project.access`, окончательную
проверку выполняет runtime. BFF принимает от 1 до 100 разных путей через
`POST /api/runtime/rust/projects/{id}/values/write`. Время ожидания учитывает размер пакета.
Клиент сверяет номер выпуска ответа, количество и порядок исходов. Показания на схеме
обновляются только по WebSocket. Запись не подменяет последнее измерение.

[Контракт монитора, разделы 6 и 7](https://github.com/Bidway/scada-editor-backend/blob/rust-main/rust/crates/contracts/docs/contract-7-monitor.md)

## Where the monitor reads the scene from

- С 1024 px селектор проекта получает ширину от 160 до 192 px. Полное название выбранного проекта доступно в подсказке.
- The open project, scene, scene list and release number live in the **editor store** (loading a
  scene writes the document, undo history and draft, so they stay together). The monitor module does
  not import `@/modules/editor`: it reads them through `useOpenScene` / `getOpenScene`
  (`core/project/openScene.ts`, registered by `bindOpenSceneStore(useEditorStore)`), and elements
  plus the runtime writes (`applyRuntimeBatch`, `clearRuntime`) through `useSceneView` /
  `getSceneView` (`core/scene/sceneView.ts`). Same store, same selectors — re-renders do not change.
- The binding happens when the editor store is created. The app layout does it explicitly for every
  section — `app/(app)/EditorStoreBinding` calls `ensureEditorStore()` at module level — so the core
  slices exist before any page renders. A page outside that layout that renders monitor hooks
  without the binding throws "bindOpenSceneStore не вызывался".

## Monitor view lock (the lock in the zoom panel)

The lock is **set in the editor and acts in the monitor**. Pressing it stores what the engineer
currently sees — `monitorView = {x, y, w, h}` in world units — in the sheet's meta element
(`isMetaElement`, next to `canvas`), so it is scene data: undo, dirty flag, saved with the
scene, visible on any machine. The editor camera is never restricted; the editor only draws a
dashed frame of the locked area. `src/core/scene/sheet/monitorView.ts` holds all the math.

- **Width-fit, not the same camera**: the monitor canvas is a different size from the editor's,
  so the monitor zooms to fit `w` into its full width and aligns the left and top edges
  (`cameraForMonitorView`). `h` is only for the editor frame.
- **Monitor with a locked view**: no zoom (Ctrl+wheel, pinch, buttons — the zoom panel is replaced
  by a badge), no middle-button pan, no horizontal wheel; the wheel scrolls vertically, clamped to
  the sheet (`lockedTopRange`; the locked top itself is always allowed even if it sits outside
  the sheet). `useSceneCameraMemory("monitor")` applies it over the browser's remembered camera
  and re-fits on resize, keeping the operator's scroll for the same scene.
- `monitorView` is in `STRUCTURAL_KEYS` of `transformElements` and restored from the default
  image: `setMonitorView` writes the base, and a copy left in overrides would win on the next save.

## Monitor picking resolves to the deepest element

`pickMonitorTarget` descends into `composition`+`children` and returns the innermost element
under the cursor, falling back to a container when no child of it is hit (so a click in a
group's padding still selects the group). `activeGroupKey` only chooses the level the descent
starts from, so enter/exit behaviour is unchanged. This makes the right-click menu agree with
`onClick` scripts, which already resolved deeply — `MonitorInteractionLayer` lays a rect over
every element with a handler at any depth and Konva takes the topmost.

Two consequences to keep in mind:

- **Double-click needs `pickMonitorContainer`, not the deep pick** — the deep pick returns a
  leaf, and entering a group by it would never fire.
- **The context menu climbs back up.** Tags and `displayed` scripts usually live on the
  *component*, while its inner primitives carry none, so `Canvas.handleMonitorContextMenu`
  walks `parentKey` from the picked element to the nearest ancestor with menu items
  (`hasMonitorMenu`). Without that, right-clicking a primitive inside a component would open
  nothing where it used to open the component's menu.

Rotation is still ignored by the pick (axis-aligned bbox) while the interaction rects honour
it, so the two can disagree at the edges of a rotated element.

## Monitor: component menu, actions, manual tag values

The monitor is `<Canvas readOnly />`: the content layer is `listening={false}`, so shapes are out
of Konva's hit graph and `e.target` is always the Stage. Hence two monitor-only mechanisms:

- **Hit-testing is ours, not Konva's** — `src/modules/editor/lib/pickMonitorTarget.ts` walks the members of
  the current level (`activeGroupKey` ?? scene root) top-down by `zIndex` and returns the element
  whose absolute bbox contains the point. Same semantics as the editor's `resolveClickTarget`, only
  downward. Right-click builds the menu from it (`modules/editor/ui/canvas/lib/buildMonitorMenu.ts`), double-click enters
  the container (`enterGroup`) — unless a `MonitorInteractionLayer` rect consumed the event, which
  is how existing `onClick`/`onDoubleClick` schemes keep working at any depth.
- **Menu items**: «Опции» when the element has `property_type === "Тег"` properties, plus one item
  per script with `displayed` (the editor checkbox «Добавить действие в монитор?»). A script runs
  through `emitRuntimeScript` → `sendAction(Number(script.id))` → WS `ACTION`, so it needs a numeric
  **server** id — an unsaved script cannot run. `ElementScript.displayed` rides in the script DTO
  (`{id?, name, script, displayed}`) and is emitted **always**, false included, because the backend
  treats the script list as complete.
- **Menu dialogs are registered, not imported.** «Открыть тренд», «Опции» and «Инспектор» live in
  the monitor, but the menu is built by the editor canvas, and modules do not import each other.
  The menu calls `monitorDialogs()` (`core/runtime/monitorDialogs.ts`); the monitor module fills it
  with `registerMonitorDialogs()`, which **every page with a canvas** calls at module level —
  the monitor and the editor (the monitor menu also opens in version preview, and «Открыть тренд»
  must work there). A page that forgets it throws on the first menu click.
- **Left click and tap open the same menu** when nothing consumed them (`Canvas.handleMonitorClick`,
  Stage `onClick`/`onTap`): a rect with an `onClick` script sets `cancelBubble`, so the menu only
  appears for a click without an `onClick` — including on an `onDoubleClick`-only element. Touch
  panels have no right button; without this the menu was unreachable there. The menu is **delayed
  by `Konva.dblClickWindow`** when a double click means something (enterable container,
  `onDoubleClick` rect) and always for touch: the menu opens under the pointer, so the second click
  would land on a menu item instead of the canvas, and on empty Stage Konva does not
  `preventDefault` a touch, so the browser's emulated `mousedown` would close the menu and its
  emulated `click` would pass for a second click (ignored via `lastTapAtRef`). A second click
  inside the window, or any dblclick, cancels the pending menu.
- **Scene navigation skips the confirmation.** `isNonWritingScript` (`core/runtime/script/eventScript.ts`)
  is a static check: `openScene(` present and no mention of `runScript`/`setProperty` anywhere,
  comments included — so any doubt keeps the dialog. `setProp`/`setState` only restyle the element
  and do not count. Menu actions (server scripts) always confirm.
- **Action arguments and choice menus** (contract `docs/contract/2026-10-02-action-args-contract.md`).
  `ACTION` may carry `args` — a JSON object the server script sees as `args`. In `onClick`,
  `runScript("Имя", {recipe: 4})` sends them; `showMenu([{label, script, args}])` opens a menu at
  the click point whose item runs `script` with its `args`. The backend silently drops a non-object
  `args` and rejects one over 4096 chars with no reply, so `normalizeActionArgs` (`eventScript.ts`)
  refuses both on our side and snapshots the object via JSON at call time. `showMenu` is a result
  intent (`res.menu`, like `openScene`; `openScene` wins if both): the click point travels through
  `emitRuntimeEvent(…, point)`, the engine passes the menu to the `showRuntimeMenu` bus slot, and
  `Canvas` (readOnly, live only) draws it with `buildChoiceMenu`. Confirmation moves to the chosen
  item («Выполнить «Скрипт»: пункт?») — `isNonWritingScript` lets a click whose script only does
  `openScene`/`showMenu` through without a dialog, otherwise the operator would get two.

**The right-click menu is sized per component.** `element.monitorMenu` (`{width, fontSize,
itemHeight}` in px — the menu *plate* with «Опции» and the `displayed` actions, not the «Опции»
modal) is set in the editor on the «Свойства» tab via `MonitorMenuSettingsBlock`, which also
renders a live preview through the same `ContextMenuPanel` the monitor uses. It rides inside
`states[].image` like `zIndex`: it is in `BASE_ONLY_KEYS` (never written to overrides) and in
`STRUCTURAL_KEYS` of `transformElements` (stripped from overrides, restored into the base from the
default image — for `composition` primitives too). `readMonitorMenu` (`src/core/scene/element/monitorMenu.ts`)
clamps it on every read. The settings come from the element that **owns** the menu — the ancestor
`handleMonitorContextMenu` climbs to — and editor menus never get any. `optionsWindow` is a dead
predecessor (sized the modal for a day): it is only stripped on load, never restored.

**Object inspector** (`ObjectInspectorModal`, contract `docs/contract/2026-10-01-object-inspector-contract.md`):
any object of the prod release, from every scene (`GET /api/runtime/projects/{id}/objects`, re-read
on a new `releaseVersionNo`), with all its properties. Values need no new channel — the engine
exposes them through the bus (`getRuntimeTagValue`, `getRuntimeTagQuality`,
`getRuntimePropertyValue`, read once a second like «Опции»). Properties arrive for the whole
project, but tags only for the subscribed scene, so the inspector registers the selected object's
tags in `runtimeTagInterest` (see the scene subscription below). A tag property writes to the PLC via `tags/write`; a local one via
`POST …/projects/{id}/properties/write` (journal kind `PROPERTY_WRITE`). Never show the written
value locally — the UPDATE that follows is what proves runtime holds it. `UNKNOWN_PROPERTY` means
the list is stale: re-read it. Opened from the monitor toolbar and the component menu, live only —
never in the archive.

**How the engine is laid out** (`modules/monitor/model/engine/`). `useRuntimeEngine` holds the
state and calls the parts in a fixed order — the order of effects is part of the contract:
`useSceneSubscription` → scene reseed effect (`reseedScene`) → `useRuntimeActions` (script and event
handlers, the operator write bridge `onTagsWritten`, bus registration, the «live» flag) →
`useLiveConnection` (session, `SNAPSHOT`/`UPDATE` intake, flush tick, stale flag) → `useArchiveMode`
→ `useTrendWatch` → `useArchiveInput`. All session values live in one `EngineBuffers` object
(`engineBuffers.ts`: `buffers.pending`, `buffers.values`, `buffers.tagMeta`, …); frames enter it through
`ingestTags`/`ingestProperties`, and `flushEngine` turns them into one `applyRuntimeBatch` (applied when the script sandbox answers — see «Script sandbox» below). The
transport is `runtimeConnection` (session request — `api/runtimeSession`, close codes —
`runtimeCloseCodes`, frame routing — `runtimeFrames`).

**The WS authenticates with a one-time ticket** (`?ticket=`, 30 s, single use) that
`/api/runtime/sessions` returns with every new session — never the JWT in the query (contract
`docs/contract/2026-10-28-auth-sessions-contract.md`, §4). Each reconnect creates a new session and
therefore a new ticket; 503 from the session route (ticket unavailable) is retried like any 503.

**The WS is subscribed to the open scene** (contract
`docs/contract/2026-10-08-ws-scene-subscription-contract.md`). `{"type":"SUBSCRIBE_SCENE", sceneId,
tags}` makes runtime send `UPDATE.tags` only for that scene's subtree plus `tags`, and put the
scene's current values into the next `UPDATE` at once. `SNAPSHOT`, `properties`, procedures and
tasks are not filtered. How the frontend drives it:

- **The subscription effect (`useSceneSubscription`)** fires on `(sceneId, sceneTags, extraTags)` and
  is called by `useRuntimeEngine` *before* the "re-run bindings on scene change" effect on purpose. **`tags` carries
  only off-scene tags** — `runtimeTagInterest` minus `sceneTags`, and no field at all when that is
  empty (`docs/contract/2026-10-09-ws-scene-subscription-tags-fix.md`). Runtime finds the scene's
  tags itself, properties and direct bindings included (`composition` primitives too). Sessions of
  one scene without `tags` share a single serialized `UPDATE`; a non-empty `tags` makes the
  session's set unique and costs runtime a per-session frame. A scene tag that freezes or shows
  «нет данных» without being in `tags` is a runtime index bug (report `sceneId` + tag path), not
  something to fix by adding it to `tags`. The full set (scene + panels) is still what decides
  locally whether the subscription changed and which values to drop.
- **Values that fall out of the subscription are dropped**, not kept: only tags in *previous ∩ new*
  survive in `buffers.values`/`buffers.pending`/`buffers.tagMeta` (intersection, because a straggler frame that
  arrived after leaving the scene is stale too). Returning to a scene therefore shows «нет данных»
  for one frame instead of a confidently wrong mimic, and the immediate `UPDATE` runs the bindings
  through `flush` (no value in `buffers.values` → not a no-op).
- `runtimeConnection` remembers the subscription and resends it in `onopen` (a new session knows
  nothing of it); `TREE_CHANGED` forgets it on both sides (`lastSubRef = null`), because runtime
  drops it and the new release's scene ids may differ — the effect resubscribes once
  `reloadRelease` redraws the scene. The archive mode never subscribes.
- **Panels that show tags outside the scene must register them** in `runtimeTagInterest`
  (`setRuntimeTagInterest(owner, tags)` / `clearRuntimeTagInterest(owner)`); the engine unions
  them into `tags`. Today only the object inspector does (the selected object's tags). A new
  consumer that skips this sees its values freeze, then reset to «нет данных».

**The monitor session is an observer, not the owner of the work.** A project runs while its
«in operation» flag is set (`GET|PUT /api/editor/projects/{id}/runtime` ⇄ `{inOperation}`,
mirrored in the store as `projectRuntimeFlags` — the flag is a separate table and does **not**
come with the project list, so it is fetched per project). Closing the tab drops the observer
only; procedures keep running. Two consequences the frontend must honour:

- `POST /sessions` answers **409** for a project that is not in operation. It is terminal —
  status `rejected`, no reconnect — because the retry loop would hide the reason behind
  «Переподключение…», and the monitor shows the backend's text on the canvas instead.
- The **first WS frame is `SNAPSHOT`** (`{tags, properties, procedures}`, where `procedures`
  are *statuses*, not events — the list is complete, so a watched recipe missing from it means
  "not running"). Its values go through `buffers.pending` + a synchronous `flush`, exactly like an
  operator's tag write. Pre-writing `buffers.values` would make the no-op guard in `flush` swallow
  them and no binding would fire, leaving the scheme at its defaults on top of a running
  process — the worst failure mode here.

**Switching scenes must re-run the bindings.** The WS session lives on `(active, projectId)`
(`useRuntimeEngine`), so changing the scene inside a project keeps it — `buffers.values` holds the
values of *every* project tag, including scenes that are not open. But `applyServerComponents`
resets `currentComponentStateByElementKey` (and the runtime overrides, see below) when the
document is replaced, and `flush` only executes bindings of tags whose value *changed*. So a
scene opened after its values already arrived would stay in its default state forever — the
telemetry keeps repeating the same value and the no-op guard drops it. The effect on `index`
(`reseedScene`, `model/engine/sceneReseed.ts`) therefore seeds property/table values and then re-runs `index.all` (filtered by
`hasKnownTrigger`) through the shared `runBindings`, applying everything in one
`applyRuntimeBatch`. Anything that replaces `elements` must keep that path intact: a scene whose
bindings never ran shows a confident but wrong mimic, which is the worst failure mode here.

**Где живёт рантайм-слой.** `applyRuntimeBatch` / `clearRuntime` остаются экшенами
`useEditorStore`, но делят работу: переключения состояний пишутся в
`currentComponentStateByElementKey` (это поле общее с редактором), а патчи свойств (`setProp`,
живые ячейки таблиц, прямые привязки) и набор «нет данных» — в `useRuntimeOverlayStore`
(`src/core/scene`, поля `overridesByKey` / `noDataKeys`). Так кадры телеметрии не пересчитывают
селекторы всех подписчиков стора редактора. Два `set()` идут подряд синхронно, React сводит их в
одну перерисовку. `applyServerComponents` сбрасывает оверрайды (`resetOverrides`) **до** смены
`elements`, а набор «нет данных» не трогает — его ведёт движок через свой diff
(`buffers.noDataKeys`). Читать оверрайды: `getRenderedElement` (нереактивно) или подпиской на
`useRuntimeOverlayStore` — как `useElementRenderState` и `NoDataOverlay`.

**Written tag values are shown once, not pinned.** After a successful
`POST /api/runtime/tags/write` the modal calls `notifyRuntimeTagsWritten` (`runtimeEventBus`), and
the engine's handler drops the values into `buffers.pending` and calls `flush` synchronously — the
operator sees the command land without waiting for a frame, which on a slow tag would be minutes.
That is the *whole* mechanism: the value carries no priority, so the next frame for that tag
overwrites it and the tag stays free to change from a script, another operator, or the PLC itself.
Never pre-write `buffers.values` — the no-op guard in `flush` would swallow the change and no binding
would fire. The handler also seeds `buffers.tagMeta` for a tag that has **no** entry yet, so a confirmed
write lifts the «нет данных» overlay off the element it just set; a tag already reporting bad
quality keeps its entry and its overlay, because our write says nothing about someone else's BAD.
There is deliberately no sticky-override map any more (`manualTagValues` and its badge are gone):
an override that outlives telemetry is a mimic that confidently shows what the hardware no longer
holds.

**The "no data" overlay is explained in the header** (#18 п. 12). `NoDataOverlay` greys an element
and draws a «?» badge, but the badge is out of Konva's hit graph (the whole monitor layer is), so it
cannot have a tooltip. `MonitorStatusBadges` therefore shows «Нет данных: N» from
`useRuntimeOverlayStore.noDataKeys` with the explanation in its title. Header labels («Инспектор»,
«Задачи», the connection status, the no-data badge) show from `lg` (1024 px), not `xl` (#18 п. 14).

## Direct tag bindings (element value ← tag)

Besides JS bindings and `propertyRefs`, an element can follow a **tag** directly: a binding
with `direct: true` + `tag: "<path>"` and an empty `code`. `buildBindingIndex` routes it into
`directTagsByTagId`, and `flush` writes the value straight into the element's render prop
(`directTarget`, normally `value`) — the same bypass live table cells use, merged through
`runBindings`' `seedPropsByKey`. Consequences worth knowing:

- **The element needs no properties of its own.** The tag scope of a JS binding comes from the
  element's own tag properties; a direct tag binding skips that entirely, which is what makes
  "bind a tag to a progress bar" a two-click operation.
- **It is deliberately excluded from JS compilation** (`bindingIndex`): an empty-code binding
  in `all` would be re-run on every scheme change and counted in the bindings-problem chip.
- **It must seed on scheme change** alongside the table cells, or a scheme opened after the
  values already arrived would sit at its default forever — `flush` only reacts to *changed*
  tags.
- У progressBar границы min и max заданы в единицах тега (по умолчанию 0 и 100).
  Заполнение и подпись используют один процент, ограниченный диапазоном 0–100.
  Для массы 76 500 кг при шкале 0–153 000 кг это половина шкалы и 50%.
  При пустом или нечисловом значении либо max ≤ min заполнение скрыто, вместо процента
  выводится прочерк. При showPercentage=false остаётся только заданная подпись.

## Script sandbox (#20 p. 1)

Bindings and event handlers used to run on the page through `new Function`, with the viewer's cookies — any user with edit rights could act as whoever opens the scheme. The fix moves them into a dedicated worker (`core/runtime/sandbox/`, plan: `docs/plan-2026-11-04-script-sandbox.md`). Done: step 1 (worker and host) and step 2 — the editor's test runs («Тест» in the binding and event script dialogs) go through `editorTestSandbox()` (one per tab, lazy). Step 3 — monitor event handlers: `runEvent` (`useRuntimeActions`) sends a one-shot `runEventOnce` with the handler's scope values captured at click time to the engine's sandbox (`useRuntimeEngine` creates one while the engine is active, in live and archive mode; clicks are only registered in live mode, and a reply is also checked against the live registration it started under). `applyEventResult` applies the reply in the old order: `runScript` calls (through `runScriptOn`, with the rights check), property writes and self intents, `flush`, then `openScene`/`showMenu`. A reply that arrives after the scheme changed (`elements` replaced) or the sandbox was disposed is dropped — no writes, no ACTION, no navigation. A handler stuck for over 1 s is stopped, and the operator sees a notice at the click point.

**Step 4 — bindings, and the tick order this changes:**

- `buildBindingIndex` no longer compiles: it keeps each binding's scope and triggers (`bindingEntry`) for routing, and every index carries a `generation`. Code compiles in the worker.
- `reseedScene` (scheme change) seeds property/table values synchronously, sets `buffers.generation`, sends `load` (all `index.all`), then `startBindings` for the bindings with a known trigger. Compile errors come back as the `load` reply → `buffers.notCompiled` and the engine's `compileErrors` (the «Проблемы с привязками» chip).
- `flushEngine` keeps its synchronous part — the no-op guard updating `buffers.values`, «no data», live table cells, direct bindings — then sends the affected bindings with **their scope values snapshotted at tick time** (missing values as `null`, so the worker never reads a value from a reset session) and `self`.
- The tick's batch (cells, direct bindings, binding intents, no-data keys — still **one** `applyRuntimeBatch` per tick) is applied on the reply through `applyInOrder`: work starts at once, application is strictly in tick order. Dropped: a reply for another `generation` (another scheme — its own rerun covers everything, since it runs every binding with a known value) and a reply started before a session reset (`buffers.epoch`, bumped by `resetSessionBuffers` / `resetArchiveBuffers`).
- Error counting and auto-disable after 5 consecutive errors are unchanged (`collectResults`, one path for ticks and reseed). A tick's bindings go to the sandbox in batches of 100 (`BATCH_SIZE` in `runBindings.ts`), one after another; the replies are glued together, so the tick still applies as one `applyRuntimeBatch`. A batch that misses its 200 ms is rerun binding by binding (only that batch): the hung one is disabled until the index is rebuilt and shown in the chip; the rest apply. A batch lost to a restart caused by someone else's request (a click) is retried once. The scheme changing between batches drops the tick (`null`).
- Visible effect: values land a few milliseconds later; on a scheme change the first frame can show defaults until the rerun answers. `self` (the rendered element) is cloned into the worker once per element per batch (structured clone keeps shared references within one message) — still the whole element, watch it on very large schemes.

- The worker runs the same pure `executeBinding` / `eventScript`; inputs are values and `self`, outputs are intents. `runScript` comes back as a list of calls — the page sends ACTION itself, with its own checks.
- Before any user code, `lockDownWorkerScope` removes network APIs (`fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, nested workers, …) and the worker's own `postMessage` / `addEventListener` from the whole prototype chain; the host channel is captured first, so a script cannot forge a reply.
- **Step 5 — the worker's own CSP**, the stronger layer: `next.config.ts` serves `/sandbox/worker.js` with `Content-Security-Policy: default-src 'none'; script-src 'unsafe-eval'` — no network at all and no script loading, so `import()` (which no JS lockdown can remove) is blocked too. This only works because the worker is a file loaded by its own URL: Turbopack builds `new Worker(new URL(…, import.meta.url))` as a **blob** worker, and a blob worker inherits the page's policy. So the worker is bundled separately by `scripts/build-sandbox-worker.mjs` (esbuild, classic IIFE) into `public/sandbox/worker.js` (gitignored), run by `predev` / `prebuild`; `SANDBOX_WORKER_URL` is the one place that names it. Editing the worker's sources while `npm run dev` runs needs a restart (or running the script). Both the general header rule in `next.config.ts` and the page matcher in `src/proxy.ts` exclude the worker, so bindings compile under the worker's own policy.
- Every request has a watchdog (`SANDBOX_TIMEOUTS`): no reply in time → the worker is terminated, restarted with the last scheme and values, and the request rejects with `SandboxTimeoutError` (`ids` of the scripts). What to do with the culprit is the caller's call. **The clock starts when the worker gets to the request, not when it is sent** (`arm` in `scriptSandbox.ts`): the worker answers in order, so only the head of the queue has a live timer. Otherwise a `runBindings` sent right after `load` (that is what `reseedScene` does) spent its 200 ms on the scheme's compilation and «hung» without ever starting — on a large scheme that killed the worker and disabled healthy bindings. The reload after a restart sits in the same queue for the same reason.
- `generation` = scheme load number. A reply for an older generation resolves to `null` and must not be applied; the worker answers stale requests (empty) so the watchdog never mistakes them for a hang.
- `/dev/sandbox` (dev build only) runs the checks in a real browser: the worker's CSP header, intents, `runScript`/`openScene`, no network, bypass attempts, no forged replies, the infinite-loop restart, stale generations, a batch with a hung binding, `null` props forgotten, a busy page not mistaken for a hung script, a run sent right after a heavy `load`.
- **Step 6 — no `eval` on the page.** The save-time syntax check (`checkScriptSyntax`) parses with acorn (function body: top-level `return` allowed, empty allowed — the backend's rule) instead of `new Function`, and reports «строка N, позиция M: …» with common acorn messages translated (`scriptSyntaxMessages.ts`; rare ones stay in English). zod runs `jitless` (`core/access/authSchema.ts`), so it never probes `new Function("")`. The page's enforced CSP has no `'unsafe-eval'` in production (dev keeps it for React/Next tooling). Scheme code needs `'unsafe-eval'` only inside the worker, under the worker's own policy. Do not add `new Function` / `eval` to page code again — run it in the sandbox.
- Not done here: enforcing the page's full CSP (still report-only, waits for the testers' violation reports).

## Procedure HUD over the scheme (#6 p. 1)

`ProcedureHud` floats over the canvas in live mode. Until a recipe is picked it is only the grip and the recipe picker (~260 px): the full strip (min 720 px) covered the top of the scheme. Its place is a per-browser setting (`procedureHudPrefs`, localStorage). A HUD never dragged keeps `x = -1` and is anchored by CSS `right`, so it grows to the left when a recipe widens it. A dragged one that no longer fits (wider HUD, narrower window) is shown clamped into the area (`fit` in `useHudPosition`, re-checked by a ResizeObserver and on recipe change); the saved place is not overwritten, so it returns when there is room again.

- Плашка процедур появляется над открытой схемой, когда в рабочем выпуске есть рецепты (#27 п. 4).
- До выбора схемы индикатор показывает «Схема не выбрана». Статус и причина соединения относятся только к открытой схеме (#27 п. 5).
