# Кэш сцен и версии документа

> Перенесено из CLAUDE.md. Держите в актуальном состоянии при правках этой области.

## Файл схемы Rust

Формат файла — JSON `SceneDocument` без версии черновика и идентификатора проекта.
Для экспорта несохранённого рисунка редактор применяет локальные изменения к документу
через те же функции, что и при записи, сохраняя исходный снимок и историю правок.
При выборе файла проверяются размер, версия формата, лист, дерево и структура рисунка.
До подтверждения данные остаются локальными. После подтверждения `readRustScene` проверяет
загрузку закреплённых шаблонов. Запись проходит через `saveRustSceneDocument` с именем
и базовой версией открытой схемы. При конфликте принудительного повтора нет.

## Просмотр черновика Rust

При создании схемы `readRustScene` возвращает документ и элементы холста из ответа POST.
Редактор устанавливает их вместе до фиксации исходного снимка. Даже пустая схема содержит
размеры листа и корневой компонент для вставки фигур. Повторный GET не нужен.

Версия приходит в одном ответе с документом. В режиме просмотра редактор показывает
лист, фигуры с начальным кадром, вложенные компоненты и экземпляры закреплённых версий
шаблонов. Пользователь с правом правки может вставлять фигуры из палитры и менять координаты в панели.
Редактор сопоставляет снимки рисунков и кадров с последним сохранённым состоянием.
При структурных правках редактор проверяет поддерево корня целиком. Если при повторе записи
сервер вернул изменившуюся ветвь вложенных компонентов, операция останавливается.
Закреплённые версии шаблонов используются для проверки плоских элементов и не попадают в PUT.
При обычной записи сохраняется порядок фигур, включая восстановленные отменой удаления.
При повторе после конфликта на свежий документ переносятся изменённые поля, вставки
и удаления с проверкой ключей, групп и кадров. Остальные части документа берутся из
свежей версии. Запрос передаёт точный номер базовой версии. После PUT элементы строятся
из ответа сервера. Повторное сохранение не дублирует фигуры. Если локально появилась неподдерживаемая правка,
сохранение сообщает об ограничении и оставляет признак несохранённых изменений.
После конфликта команда «Применить мои правки» перечитывает серверный документ и переносит
только локальные правки в ту версию, которую пользователь видел в сравнении. Если схема снова
изменилась или фигура удалена, либо ключ новой фигуры занят, правки остаются в текущей вкладке. Кэш хранит элементы
вместе с номером версии, а при повторном открытии редактор проверяет актуальность документа.
Java по-прежнему читает версию перед документом, теперь эту пару запросов выполняет BFF.

Кнопка «Документ схемы» открывает полный JSON черновика после сохранения правок на холсте. Кнопка «Настройки проекта» читает версионируемый документ с внутренними
тегами проекта. Оба окна отправляют весь документ с номером показанной версии.
При конфликте или ошибке валидации введённый JSON остаётся в окне. При успешном
слиянии сцены редактор показывает документ из ответа сервера. Для настроек проекта
Rust требует актуальную базовую версию.

Панель истории черновика Rust читает список и отдельную версию через BFF. Список
подгружается по курсору `beforeVersion`, который вернул шлюз. Выбранная версия
отрисовывается с её закреплёнными шаблонами. На время просмотра холст доступен только
для чтения, черновик и его базовая версия сохраняются. При выходе возвращаются и
несохранённые правки.

При выборе даты редактор переводит местное время в UTC и показывает последнее сохранение
на этот момент. Восстановление требует права правки и подтверждения. Шлюз создаёт новую
версию черновика с отметкой «Восстановление». Редактор открывает эту версию и обновляет
историю. При отказе сервера текущий просмотр и отложенные изменения остаются доступны.

## Scene cache (fast scene switching)

For Java, `src/core/project/scenes/sceneCache.ts` keeps the original response per
`(projectId, sceneId)` in tab memory; `loadScene` applies it through the same
`applyLoadedScene` → `applyServerComponents` path as a network load, so editor and runtime
behave identically either way. After `loadSceneList`, every scene of the project is prefetched
in the background (2 at a time, pinned tabs first, stops when the project changes).

- **The cached `version` is the base of that exact document** and becomes `sceneVersion` on a
  hit. In Java the BFF fetches it before the scene request starts, so the
  document can only be newer than its number — the harmless direction (an extra server merge),
  never a silent overwrite. `undefined` = unknown, and such an entry is not a hit.
- A Java cache hit is revalidated in the background with `versions?limit=1`. Different number → refetch
  and swap quietly **only if the scene is untouched** (`!isDirty`, same `documentGeneration`);
  otherwise leave it and let the normal save-conflict path handle it.
- Whoever changes a scene on the server must update the cache: a successful save drops the
  entry and puts the tree from the response; restore does the same; `deleteScene` drops.
  `loadScene({keepHistory})` never reads the cache and uses `fresh` so it cannot pick up a
  background request started before the save. A request's result is not stored if the entry
  was written or dropped while it was in flight.
- Entries are cloned on read: `transformElements` reuses some input objects (bindings) by
  reference, so without the clone a store edit would leak into the cache.
- In development `loadScene` logs `[scene] … загрузка / распаковка / отрисовка` timings.

## Разбор ошибок контрактов Rust

Обработчик ошибок редактора понимает `application/problem+json`. Для ошибки проверки показывает
путь и текст первого поля, для отказа в доступе — причину и требуемый уровень. Незнакомый код
обрабатывается по HTTP-статусу.

Сохранение связывает `version_mismatch` и `merge_conflict` с существующим сравнением версий.
В отчёте об успешном слиянии Rust 1.24.0 поле `label` содержит подпись, а `node` и `items`
задают адрес сущности. Пустой список шагов указывает на узел или заголовок документа.
При 409 `merge_conflict` используется тот же адрес без индексов. Последний шаг без ключа
допустим только в отчёте об успешном слиянии при `reorder_dropped`. Окна холста и JSON
показывают подпись, вид конфликта и полные версии сущности с поддеревьями. При отсутствии
поля `items` строка остаётся видимой, но повторная запись поверх блокируется, как и при
неверном адресе, составе сторон или номерах версий. Удалённый на сервере объект нельзя
восстановить переносом координат. Другие ошибки RFC 9457
со статусом 409 показываются как ошибки сохранения и не предлагают перезаписать схему.
Если ответ `merge_conflict` неполный, окно показывает все распознанные строки и предупреждение.
Запись поверх серверной версии недоступна, а локальные правки остаются на холсте.

## Document versions (undo → versioning)

При сохранении сервер сначала удаляет отсутствующие поддеревья. Если после разгруппировки прежняя группа исчезает, её бывшие дочерние элементы передаются как новые узлы с прежними ключами и содержимым. Ссылки на их свойства сохраняют ключ элемента и имя свойства. При загрузке серверного дерева редактор восстанавливает числовые ID этих ссылок.

В окне конфликта JSON-поле `image` внутри состояния раскладывается на различающиеся поля геометрии и вида. Служебные поля скрыты. Если расхождения только в них, диалог показывает краткое описание, например «Изменён порядок слоёв». Значения «Было / У вас / На сервере» переносятся на узком экране. Если автор серверного изменения совпадает с текущим логином, окно показывает «В другой вкладке».

Если в новой версии удалён компонент, который пользователь изменил, повторное сохранение со старым ID недоступно. Диалог предлагает скачать локальную копию схемы с правками, посмотреть сохранённую версию или вернуться к редактированию. Холст остаётся несохранённым до успешного сохранения. Для остальных конфликтов доступно сохранение поверх.

Для состояния круга окно конфликта показывает «X центра» и «Y центра». Центр вычисляется отдельно в каждой версии по её габариту и радиусу.

Contract: `docs/contract/frontend-contract-changes.md` (revision of 17.08.2026). The unit of history is the **whole scene**, not an action. Client-side Ctrl+Z (zundo) is unrelated and stays.

- **Save envelope.** `exportScene` sends `PUT {components, scene_id, based_on_version, save_kind}`. `save_kind` comes from an explicit `kind` option (`MANUAL` / `AUTOSAVE`) — never inferred from `silent`, which only means "no toast"; `"RESTORE"` is server-only and sending it is a 400. The BFF (`src/lib/saveEnvelope.ts` + `api/editor/components/route.ts`) forwards that `PUT` to the backend unchanged — one shape, no alternatives; the transitional `EDITOR_SAVE_ENVELOPE` flag that used to switch body *and* method has been removed along with the legacy `POST`-with-a-bare-array path. Responses are still normalized to `{components, version_no}` (`normalizeSaveResponse`), and a missing `version_no` is the signal that the response shape is not guaranteed — the store then reloads the scene instead of trusting the returned tree.
- **`PUT` means "here is the entire scene".** A component missing from the body is **deleted** by the backend. `buildComponentTree` already serializes every element of the scene, so this needs no diffing — but it also means there is deliberately **no out-of-band `DELETE`** any more: `deleteSelectedElement` and `ungroupSelected` only mutate local state and let the next save persist the removal. The BFF `DELETE` route is gone entirely — nothing called it. Consequence to keep in mind: a deletion that is never saved is a deletion that never happened.
- **`based_on_version`** comes from `sceneVersion`, learned via `GET …/versions?limit=1` (`refreshSceneVersion`) because the plain scene GET does not carry it today. When there are no versions the field is **omitted entirely** — sending it against a version-less scene is a 400.
- **409 is not an error path.** For a *manual* save it fills `saveConflict` and opens `SaveConflictDialog`; the canvas is untouched and `isDirty` stays true. One code path covers both `version_mismatch` (no `conflicts` list) and `merge_conflict` (with one); only the wording differs. **Merging only ever happens for `PUT` + `MANUAL`**, so an *autosave* 409 is routine and must not raise a modal: it sets `staleBaseVersion` (rendered by `StaleVersionBanner`) and deliberately leaves `sceneVersion` alone — advancing it would send the next manual save with someone else's base and overwrite their work without the merge dialog ever appearing. A `merged` block on a *successful* save must be surfaced (`reportMergedChanges`) **even when `changes` is empty** — the empty case still means the save landed on top of a newer version. In conflict rows, `path === "Сцена"` is a reserved address for a top-level ordering conflict, not a component of that name (`formatConflictPath`). Geometry and looks travel as one JSON `image` per state, and the server reports a conflict on that blob whole — so `base`/`yours`/`theirs` are run through `conflictColumns` (`modules/editor/lib/conflictValues.ts`): when they parse as JSON objects, only the differing fields are listed, labelled from the property schemas («Ширина: 120»), long values clipped with the full text in a tooltip; anything else is shown as is. `entity` is shown in Russian (`formatConflictEntity`), unknown kinds verbatim.
- **«Сохранить» is enabled only while `isDirty`.** Everything a save persists — the sheet size and the monitor view included — lives in `elements` (meta element), so `isDirty` (`elements !== savedElementsSnapshot`) misses nothing; a save without changes would not create a version anyway. The store subscriber recomputes `isDirty` *at the moment* `elements` change, so whoever swaps the document **sets `savedElementsSnapshot` first, then `set({elements})`** (returning from the monitor, leaving a version preview) — the other order flagged an untouched scheme as changed. A freshly created scene is marked saved (`markSceneSaved(false)`) right after its empty document goes in. **An empty sheet with no scene is never dirty** (`scene == null && elements.length === 0`): every canvas reset (`setCurrentProject` when the editor opens, going to the monitor, a foreign scene) puts a *new* `[]` while the blank sheet has no snapshot, so by reference alone it read as changed and picking a scheme asked «Схема не сохранена» (#10 п. 3). An open scene emptied by the user, or anything drawn on the blank sheet, still counts. The open scene's tab carries the same dot as section tabs (`SceneTabs` `dirtySceneId`); like the header badge, neither shows during a version preview.
- **A script that does not parse fails the whole save** (400, backend since 25.09.2026; `scripts[].script`, `events[].script`, binding `code`, `properties[].onChange`, all parsed as a *function body*). The editors check first with `checkScriptSyntax` (`core/runtime/script/scriptSyntax.ts`, `new Function` — parses, never runs) and disable «Сохранить»; `OnCanChange` only warns, the backend does not check it. Component scripts are **JavaScript** (GraalJS on the server), not Java, whatever old labels said. A failed *autosave* keeps its reason in `autosaveError`: toast only when the reason changes, then `AutosaveErrorBanner` — otherwise the same 400 would toast every 10 minutes. Any successful save or document switch clears it; «Скрыть» is local to the banner so the next tick does not re-toast.
- **Document shape differs between endpoints.** The save response puts an *array* in `components`; the restore response puts the *whole document* there, and a plain document GET uses `children`. `rootComponentsOf` (`src/core/project/versions/documentComponents.ts`) is the single place that resolves all three — reading `components` with `Array.isArray` on a restore response silently yields `[]` and wipes the canvas.
- **Someone else's save is announced over STOMP** (`useSceneChangedNotifications`, mounted once in
  `EditorClient`): native WebSocket `/ws/editor/websocket` via the gateway, topic
  `/topic/scenes/{sceneId}` for the open draft scene, body `{type: "SCENE_CHANGED", scene_id, version_no, user_name}`. It is a notice, not
  sync. Whether to show it is *derived* (`visibleSceneChange`): only for the open scene, only when
  `version_no > sceneVersion` (that is how our own save is filtered — `PUT` writes its version there),
  and never while `isSaving` (our own message can beat the `PUT` response). `SceneChangedBanner`'s
  «Перезагрузить» drops the scene-cache entry and reloads, asking first about unsaved work; in
  `versionPreview` there is no button. The old catalog STOMP (`/ws`, `/topic/device-tree/…`) was dead
  on both sides and has been removed.
- **History endpoints** are proxied under `/api/editor/history/{scenes|templates}/{id}/…` (`src/server/proxy/editorHistoryProxy.ts`). `docType` is whitelisted because it is interpolated into the backend URL; `kind` may repeat, so use `getAll`. Paging uses a `to = created_at` cursor, never an offset.
- **Version preview** reuses `Canvas readOnly` (the monitor's path). Entering stashes live state in a module var, pauses `temporal`, and marks the scene saved so the dirty flag describes the version, not the user's work; exiting restores everything including `savedElementsSnapshot`. **Anything that can mutate or persist must bail on `versionPreview`** — `exportScene`, the autosave tick, the properties panel, and the unload warning (`hasUnsavedWork`, which reads the stash) all do. Crossing a document boundary (`loadScene`, `createScene`, `deleteScene`, `setCurrentProject`) calls `discardVersionPreview`, which drops the stash rather than restoring it into a different scene.
- **«Вернуться к предыдущему сохранению»** (#21 п. 4) после восстановления из истории выбирает
  версию, которая была текущей перед восстановлением. После возврата с панели следующий шаг
  ищет более раннее ручное сохранение относительно содержимого на холсте. Вкладка хранит
  номер версии, созданной кнопкой возврата. Перед записью `restoreVersion` под общим замком
  проверяет, что подтверждение относится к той же схеме и актуальной серверной версии.

### Сохранение документов Rust 1.24

После PUT основой следующих правок становятся document, versionNo и kind из ответа.
Для autosave ручное сохранение разрешено даже при чистом холсте. Таймер по-прежнему
пишет только при изменениях. Отчёт merge относится к результату конкретной записи.
При reorder_dropped показываем пропущенную перестановку и оставляем порядок из ответа.

При 409 редактор полного JSON сохраняет введённый текст. Для записи поверх чужой версии
нужны свежий GET с совпадающим currentVersion и подтверждение. Исходная версия в сторе
проверяется отдельно. Автоматической повторной записи нет. Локальная проверка устройств,
картинок и полей вариантов дополняет серверную валидацию и не преобразует значения.
