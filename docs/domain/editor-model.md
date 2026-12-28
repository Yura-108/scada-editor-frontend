# Модель редактора: элементы, состояния, сериализация

> Перенесено из CLAUDE.md без изменений. Держите в актуальном состоянии при правках этой области.


The editor state lives in `useEditorStore` — assembled in `src/modules/editor/model/editorStore.ts` from the zone slices in `model/slices/`, imported from `@/modules/editor` (Zustand wrapped in **zundo** `temporal` for undo/redo; only `elements` is persisted to history via `partialize`). Understanding these cross-cutting concepts requires reading several files together.

## Скрипты документов Rust

В редакторе документа схемы, настроек проекта и шаблона вкладка «Скрипты» использует
`readScripts` из `modules/editor/lib/rustScripts.ts`. Обход идёт по собственным компонентам
и вычисляемым тегам. Ссылки на экземпляры остаются в документе без раскрытия.
Правки привязаны к позиции в неизменённом снимке JSON. При возврате в JSON или сохранении
`applyScriptChanges` записывает только изменённые строки в новую копию документа.
Диалоги сохраняют документ через штатные маршруты с контролем версии и прав.

Локальная проверка использует Acorn и eslint-scope без исполнения кода. Наборы имён
для пяти видов проверяются тестом по `script-*.d.ts` из контрактов Rust.
Области видимости из DOM и Web Worker не добавляются. Неизвестное имя в привязке даёт
предупреждение, кроме чтения под защитой `typeof`. Одинаковые замечания на строке объединяются.
По контракту 3 версии 1.24 браузерные скрипты используют `self.V11.ST`.
Для `self['V11'].ST`, вычисляемых ключей и переменного аргумента `self.$quality`
привязка получает предупреждение, клик — ошибку. Путь `project['CIP.V101'].ST`
допустим. В серверной формуле ключи и путь качества должны быть постоянными.
Действия и реакции могут вычислять пути. Проверка учитывает затенение глобальных имён.
Перед отправкой документа с синтаксической ошибкой редактор просит подтверждение.
Путь скрипта в ответе сервера заменяется его подписью. Это не заменяет проверку выпуска, включая разрешение
путей, существование таблиц и права на запись. Воспроизведение скриптов в мониторе
относится к отдельному сценарию.

## Flat element array + two kinds of membership

`elements: DiagramElement[]` is a **flat** array. Hierarchy is expressed by keys, not nesting:

- `parentKey` — every element points at its container (or the scene id at the root).
- `children: string[]` — **only logical components** (the tree the user cares about).
- `composition: string[]` — **primitive members** (lines/circles/rects/... that form a component's drawing). Hidden from the logical tree; baked into the component's image on save.

Classifiers (in the store): `isComponentEl` (a promoted group `isComponent===true`, or a `complex` type from `elementRegistry`) vs `isLeafPrimitive`. A plain `group` is a "dumb" visual grouping; it becomes a logical **component** only via the explicit **"Создать компонент"** action (`createComponentFromGroup`), which moves primitive descendants into `composition` and sets `isComponent`. Nested dumb groups are dissolved on the way, and their members are shifted by the group's offset via `shiftElementPositions` — base **and** every state's overrides; shifting only the base put moved shapes back on their stale local coords (#18 p. 7). `disassembleComponent` reverses it. `groupSelected` itself stays "dumb" (puts everything in `children`).

**Traversal rule of thumb — get this right when touching the store:**
- Geometry (`getElementBounds*`, `getDescendants`, `getAbsoluteRenderedPosition`) walks by **`parentKey`** → already sees composition primitives, no change needed.
- Lifecycle / state-propagation / copy (`getDescendantKeys`, cascade delete, `recomputeAncestorBounds`, paste/import/template key-remap) must use **`[...children, ...composition]`**.
- Logical tree + serialization children walk **`children` only**.

**Names of new elements.** New elements are named «Круг 1», «Дуга 2»… (`nextElementLabel`, `modules/editor/lib/elementNames.ts`,
  #18 п. 9): next free number per type across the scene. Types whose `label` is drawn on the canvas
  (button text, checkbox/toggle caption, progress bar, rectangle fallback) keep their own default —
  a number there would show on the scheme; the checkbox caption is «Флажок». «Слои» show the label,
  or the Russian type name when it is empty or the legacy «Element» (`elementDisplayName`).

## The canvas lies under the panels

The Stage spans the whole workspace; the side panels and the tools panel float above it (a panel
collapses by animation, and the Stage is not resized per pixel of dragging its edge). So anything
that *fits* — «Вписать схему», «Вписать лист», the first camera of a scene without a saved one —
fits into `visibleCanvasArea(canvasRect)` (`ui/canvas/lib/visibleArea.ts`), not into the whole
`canvasRect` (#10 п. 2). Overlays are found by `data-canvas-overlay="left|right|top"`, the canvas
by `data-canvas-root`; a collapsed panel (translated off the canvas) does not count. A new overlay
over the canvas must carry the attribute too.

После создания схемы редактор ставит центр листа в центр видимой части холста при 100%. Для существующих схем действует память камеры, а «Вписать лист» по-прежнему помещает на экран весь лист.

## Coordinates, states, and rendering

- Child coordinates are **local to the parent container**. Absolute position = sum of rendered `x/y` up the `parentKey` chain (`getAbsoluteRenderedPosition`).
- **Groups store x/y/w/h in the base element; leaf elements store visual props in per-state `overrides`.** `getRenderedElement(el)` returns `{...el, ...currentState.overrides}` — always render/measure via it, never raw `el`. Never write a group's position into overrides (it desyncs `recomputeAncestorBounds`).
- Each element has `states` (`ComponentState[]`, e.g. "Нормальное"/"Авария"). State changes propagate across a component's subtree **by state name**. `currentComponentStateByElementKey` tracks the active state per element.
- Canvas rendering is **Konva** (`react-konva`). `src/modules/editor/ui/canvas/Canvas.tsx` is a thin orchestrator (Stage + layers in `layers/`, click and menu logic in `hooks/`, monitor clicks in `hooks/useMonitorClicks.ts`); the actual rendering lives in `src/core/canvas/` (shared with the monitor) — `shapes/ShapeElement.tsx` (leaf shapes) and `GroupNode` in `shapes/CanvasNode.tsx` (recursive group/component, renders `[...composition, ...children]`), wired via an `EditorRenderContext` object (`core/canvas/types.ts`). Shapes read the scene through `useSceneView` (`core/scene/sceneView.ts`, the editor store binds itself), never `useEditorStore` directly. Stage interaction/pan/zoom/marquee is `src/modules/editor/ui/canvas/hooks/useStageInteractions.ts`; pure geometry helpers are in `src/core/scene/`.

При сохранении схем, шаблонов и настроек Rust невидимый символ в имени вызывает ошибку
с путём к полю, например `document.root.children[0].component.name`. Содержимое скриптов
и произвольные JSON-значения тегов не проверяются как имена.

В документах Rust имя фигуры используется в списке слоёв. Надпись на холсте задаётся через `props.text`.
В редактируемом черновике Rust встроенная палитра работает по клику и перетаскиванием.
Координаты указателя переводятся через камеру в систему корневого компонента с учётом
его поворота и сетки. Новая фигура входит в `composition` выбранного контейнера (по умолчанию корня).

Контейнер редактируемого компонента хранит в `rustDrawing` снимок модели Rust.
Операция заменяет рисунок, кадры, свойства ПЛК и жесты только этого контейнера, затем строит его элементы
тем же преобразованием, что и при загрузке. Компоненты внутри экземпляра закреплённого
шаблона не получают снимок. В режиме просмотра версии редактирование заблокировано.

Для Rust `activeGroupKey` хранит ключ открытой группы или вложенного компонента.
Корню соответствует `null`. В `canvasScope` выбираются только прямые дети этого уровня.
Если часть рисунка выступает за контейнер, щелчок по ней тоже выбирает контейнер.
Экземпляры шаблонов не раскрываются. При выходе выделяется покинутый контейнер,
а его родитель становится текущим уровнем. Переходы не меняют документ и историю.

Группа рисунка задаётся полем `parent`. В JSON координаты её членов заданы от компонента,
на холсте — от группы. Поворот `rotation` действует на фигуру целиком, `rotate` задаёт
поворот содержимого. При копировании новые ключи получают и группа, и её потомки.
Ссылки из отличий кадров переносятся по карте ключей. При удалении соответствующие
отличия удаляются вместе с фигурами. Один завершённый жест создаёт одну запись zundo.

Вкладка «Вид» меняет поле в начальном кадре, если оно там переопределено, иначе в базе.
Источник значения `props.source` всегда хранится в базе. Надпись сохраняет подстановки по имени,
даже когда в представлении уже видны значения по умолчанию. Вкладка «События» правит
`gestures` компонента, по одной записи на жест. Серверные действия выбираются по ключу.
При повторном сохранении после конфликта замена уже изменённого жеста блокируется.

В редакторе Rust `measuredBox` получает локальную рамку через `renderedLeafBounds`, общий расчёт с `getElementBoundsRendered`.
Опорная точка фигуры в документе может отличаться от начала рамки. При переносе и растяжении
сохраняется это смещение с учётом масштаба. Нулевая ось линии не участвует в делении,
допуск указателя в экранных пикселях не входит в размеры документа.

Отражение рисунка Rust меняет геометрию в текущем кадре через `editFrameDrawing`.
Общая ось проходит через центр габаритов выделения в системе координат родителя.
У группы отражаются потомки, у отдельных фигур — локальные оси через `flipX` и `flipY`.
Угол поворота фигуры меняет знак. Угол начала дуги остаётся частью её локального рисунка.
Konva и контур выделения используют одну проекцию `rustMirror`. В кадре явное значение
`false` снимает отражение базы. Положение компонентов и экземпляров остаётся без изменений.

Меню правой кнопки в черновике Rust использует тот же выбор на холсте, что и левый клик.
Порядок задаётся в базе через `props.zIndex` фигур и `zIndex` узлов одного родителя.
При переносе в группу `transformLayouts` пересчитывает координаты базового рисунка и каждого
кадра через повороты обеих цепочек родителей. Группа расширяется без растяжения содержимого.
Перенос меняет только рисунок одного компонента и занимает один шаг истории.

Дерево Rust собирается из актуальных снимков всех редактируемых контейнеров.
Для вставки используются мировые координаты и суммарный угол выбранного родителя.
Узел экземпляра сцены хранит `rustInstance`, загруженная версия хранится отдельно в `rustTemplate`.
Фигуры и компоненты внутри шаблона остаются только для чтения. Параметры `tagDefault`
подставляются при отрисовке конкретного экземпляра. Уровни операторов и видимость действий
передаются в `args` без изменения определения шаблона.

## Snapping (grid = 20)

`snap(v) = round(v/GRID)*GRID`, `GRID=20` (`src/core/scene/geometry/grid.ts`). **Snapping must happen in world coordinates.** Konva's `e.target.x()` is already parent-local/world (independent of camera pan/zoom), so `snap(e.target.x())` on drag is correct. Drops convert screen→world *before* snapping in `EditorClient.tsx` (`(localX - camera.x)/camera.zoom`). All group paddings are multiples of `GRID`, so grouping/move preserve alignment. When adding a new interaction that sets position/size, snap it.

**The circle is the one type with two anchor points.** The model stores the bbox top-left in `x/y` (plus `radius` and `w = h = 2·radius` — keep all three in sync), but every interaction speaks in terms of the **centre**: the dragged Konva node's position *is* the centre, so `useMultiDragAndGuides` snaps it absolutely (`snapAbsolute`, unlike line/polygon whose inner node carries an offset), `CircleResizeHandle` snaps the radius to `GRID` live and keeps the centre fixed by committing `x = cx − r`, and the properties panel shows «X/Y центра». Centre on a node + radius a multiple of 20 puts the bbox on the grid too. Break the pairing and the shape jumps at drop — the preview grows around the centre while the commit grows around the corner.

## Group frames hug their content

В свойствах группы ширина и высота видны с точностью до двух знаков после запятой. При фокусе поле показывает точное значение, которое используется для расчётов и сохранения.

`recomputeAncestorBounds` (`src/modules/editor/model/elementTree.ts`) pads with `GROUP_PADDING` — the **same**
constant `unionBounds` uses when a group is created. It is now **0**: the frame runs exactly
along the members' outline (geometric edges — stroke width is not part of the bounds). It was
20 before, so older saved schemes keep the 20px margin until their group is next edited. Any
non-zero value must stay a multiple of `GRID`. There used to be a second
`RECOMPUTE_EXTRA_PADDING` on top, so a group was born with a 20px margin and jumped to 40 the
moment any member moved; the origin-shift it claimed to compensate for is actually handled by
the counter-shift loop that adjusts children in base *and* in every state's overrides.

With no margin, a group made only of horizontal (or vertical) lines has `h` (or `w`) of 0, so
its background `Rect` in `GroupNode` — the group's only hit area — has no fill to click. That
`Rect` therefore gets an invisible `hitStrokeWidth` whenever a side is below `MIN_SIZE`.
The selection / active-group frame is **not** drawn by that background `Rect` (it sits under
the members, so an edge shape would hide it): `GroupFrame` in `CanvasNode.tsx` draws it
*after* the members as two non-listening `Rect`s — a `handleFill` halo under a solid
solid line — `selection` blue for a selected group, `activeGroup` orange for an entered one (the
only way to tell "inside the group" from "group selected"), both with
`strokeScaleEnabled={false}` so the width is in screen pixels. The line stands **2 screen
pixels** outside the content (`FRAME_GAP_PX`) — a purely visual offset, the group's
`x/y/w/h` stay on the content. Converting screen px to world units needs `zoom`, which
`GroupFrame` reads through its own `camera.zoom` subscription (never through ctx); it is
mounted only while the frame is visible.

Members are filtered through `isBoundsContributor` (`src/core/scene/geometry/boundsContributor.ts`)
before the union: `visible: false` (CONTUR's `contur_meta` element used to stretch frames to
the origin), zero-size elements (which pin a corner while drawing nothing), and empty groups
(whose bounds fall back to their own already-padded `w/h`, compounding ~80px per nesting
level). Point-based types (line/curve/polygon) pass through — their bounds come from points,
so a horizontal line's `h: 0` is not "empty". The filter lives there rather than in
`getElementBounds` on purpose: that module also feeds fit-to-screen, the selection frame and
smart guides.

`POSITIONAL_KEYS` in `updateElementVisual` gates the recompute, so it lists everything that
moves the measured box — not just coordinates but `text`/`fontSize`/`fontFamily`/`bold`/
`autoWidth` (text is measured by `measureText`, not `w/h`), `rotate` and `visible`.

Frames are **not** migrated on load: an old scheme tightens when its group is next edited.

## Serialization round-trip (bake ↔ unbake)

The backend stores each component's visual state as an **opaque JSON string** in `states[].image`, so the frontend can enrich it without a contract change.

- **Save** (`src/core/scene/serialization/buildComponentTree.ts`, called from `exportScene`): builds a nested `ComponentCreateDto` tree from the flat array. For a component, `composition` primitives are **baked** into each state's `image` as a `composition: [descriptor]` array (per-state, matched by state name); only `children` (components) become nested nodes. Plain groups serialize primitives as nodes (unchanged legacy behavior).
- **Load** (`src/core/scene/serialization/transformElements.ts`, called from `loadScene`): flattens the nested tree back, **unbakes** `image.composition` descriptors into flat primitive elements re-parented into the component, restoring `isComponent`/`composition`. Base `x/y/w/h` come from the *unstripped* default image.

When changing one side, keep the round-trip symmetric. There is a headless way to check it: transpile these two modules + `createUuid` with `npx tsc … --module commonjs` and exercise `buildComponentTree`→`transformElements` in a Node script (they have almost no runtime deps).

Дескриптор примитива хранит `label` и визуальные поля выбранного состояния, включая `text` и подписи. У свойств внутри `composition` сериализуется содержимое без серверных ID. При разборе компонента свойства снова сохраняются как строки новых узлов.

**Server ids of nested entities must round-trip.** Every nested entity that the backend numbers carries a `serverId` next to its local `id`: `ComponentState.serverId`, `ElementScript.serverId`, `TagBinding.serverId`, `ElementEventEntry.serverId`. The local `id` is a uuid used as a React key and must never be sent. `transformElements` / `parseBindings` / `parseEvents` set `serverId` only when the backend actually sent one, and `buildComponentTree` emits `id` only when `serverId` exists. A missing id on an *existing* entity reads as "deleted and recreated" — history is lost and merging reports a phantom conflict; renaming without an id is the case that actually breaks. Bindings additionally echo the pair the server assigned (`componentPropertyId` + `componentPropertyName` → `component_property_id` + `component_property_name`): the name is what lets version restore survive a property being deleted and recreated, so never strip it. Anything that **clones** elements (`cloneElementsWithOffset` for paste/duplicate, `addTemplate` for placing a palette template) must strip all of them via the `detachServer*Ids` helpers — the copy is a new entity, and carrying the original's ids tells the server the entity moved. One deliberate exclusion: **nothing server-assigned goes inside an opaque blob** — neither the binding JSON in `script` nor the baked `composition` descriptors in `states[].image`, because those blobs are rebuilt on every save and compared whole during merge.

## Библиотека шаблонов Rust

Библиотека в шапке редактора читает версионируемые документы Rust. Правки JSON, создание,
восстановление и удаление требуют `templateLibrary`. Сохранение и удаление проверяют номер
базовой версии. Экземпляры продолжают ссылаться на закреплённые версии. С правом правки
проекта можно перевести экземпляры на выбранную версию и увидеть снятые аргументы в отчёте.

Ответ `upgrade` с HTTP 200 может содержать пропуски. Только записи из `scenes` обновляют
версии и сбрасывают кэш. Для `skipped` показываются имя, идентификатор и ошибки полей.
Если пропущены все схемы, отчёт показывает предупреждение. До версии 1.19 поле
`skipped` отсутствовало, поэтому клиент подставляет пустой список.

Автопривязка Rust принимает полный корень каталога. Отчёт показывает затронутые схемы,
ненайденные устройства, отсутствующие поля и сохранённые прежние привязки.

## Вкладки и выбор проекта

В полосе вкладок стрелки, Home и End переключают вкладки с клавиатуры. Закрепить или
открепить любую схему можно в списке «Схема» в шапке редактора. Боковые панели
«Палитра и слои» и «Свойства» имеют разные названия для экранного диктора. Содержимое
свёрнутой панели недоступно для фокуса до её открытия.

Кнопка «?» в шапке открывает инструкцию для активной вкладки («Редактор» или «Рецепты»). Она доступна и до выбора проекта.

Редактор рассчитывает, сколько вкладок помещается между боковыми панелями. Активная вкладка остаётся на полосе, «Рецепты» имеют приоритет среди остальных. Меню «Ещё N» показывает скрытые вкладки в сохранённом порядке. Пока схема не открыта, вкладка «Редактор» доступна и в проекте с закреплёнными схемами.

Действия проекта раскрываются под строкой выбора. Удаление отделено от остальных команд. В списке схем подсветка булавки показывает закрепление.

## Properties travel with the scene

`element.properties` are **ordinary scene data**, not a separate resource. `buildComponentNode`
sends the **complete** list for every element type; the backend treats the list as the whole set
for that component (missing = deleted, matched first by `id`, then by `name`) and creates the
new ones itself. A binding can attach to a property created in the same request via
`component_property_name`, which is why that field is now always sent.

Consequences worth knowing:

- **A property can be created on an element that does not exist on the server yet.** That is the
  point of the design — it is what makes palette templates work. Owners are therefore addressed
  by **element key**, never by `component_id` (which is `null` until the first save and would
  match every other unsaved element).
- `addProperty` / `editProperty` / `deleteProperty` are **local `set()` mutations**: they enter
  undo and mark the scene dirty. The old machinery is gone — no write queue, no
  `based_on_version` per property, no version re-fetch after each edit, no two-phase
  "save then provision".
- **Exactly one network call survives**: renaming an already-saved property still goes through
  `PUT /api/editor/tags/{id}` (`renamePropertyOnServer`). Its original reason is gone — recipe
  setpoints used to be keyed by the row **name**, and only that endpoint migrated them — but
  recipes no longer reference properties at all (see below), so nothing on the frontend now
  depends on this call. It is kept because what else that backend endpoint does is not visible
  from here; removing it is a deliberate separate change. **It writes a new scene version**
  (`version_no` in the response, contract `2026-09-25-script-syntax-check-contract.md`, `scada-r9lr`):
  `adoptPropertyEditVersion` takes it as `sceneVersion` *before* the local rename, but only if it
  is our base or base + 1 — any other number means someone else saved in between, so the base is
  kept and `staleBaseVersion` raised (adopting it would let the next save skip the merge). It also
  drops the scene-cache entry.
- `PropertyCreateDto.id` is optional and identity inside a component rests on the **name** — hence
  the duplicate-name check in `addProperty`/`editProperty` (the backend matches by name too).
- A property has **three names** (contract `docs/contract/2026-09-24-property-label-contract.md`):
  `name` — the script address (`OP.V`, `component_property_name`), `label` («Имя») — what the
  operator sees in the monitor's «Опции», `gateway_name` («Имя для шлюза») — formerly
  `description`. Properties travel as whole objects, so `normalizeProperty`
  (`transformElements.ts`) maps `description → gateway_name` and **drops** `description` on every
  way in (scene/template load, baked `composition` descriptors, JSON import); otherwise the old
  name would ride along to the server. Table cells bound to `field: "description"` still render
  `gateway_name`.
- `propertyRefs` address a neighbour's property by `componentKey` + `propertyName`; the numeric
  `propertyId` the runtime routes by is filled in from the save response
  (`resolvePendingPropertyRefs`).
