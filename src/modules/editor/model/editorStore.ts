import { create } from 'zustand/react';
import { sceneView } from './rustFramePreview';
import type { FrameSelection } from '../lib/rustFrames';
import type { SceneViewState } from '@/core/scene';
import { temporal } from 'zundo';
import type { EditorProject } from '@/core/project';
import { bindEditorStore } from './editorStoreRef';
import { bindActiveStateReader, bindSceneViewStore } from '@/core/scene';
import { bindCurrentProjectStore } from '@/core/access';
import { bindOpenSceneStore } from '@/core/project';
import { editorSession } from './editorSession';
import { createCameraSlice, type CameraSlice } from './slices/camera.slice';
import { createSelectionSlice, type SelectionSlice } from './slices/selection.slice';
import { createSaveSlice, type SaveSlice } from './slices/save.slice';
import { createVersionsSlice, type VersionsSlice } from './slices/versions.slice';
import { createProjectsSlice, type ProjectsSlice } from './slices/projects.slice';
import { createScenesSlice, type ScenesSlice } from './slices/scenes.slice';
import { createLayoutSlice, type LayoutSlice } from './slices/layout.slice';
import { createStatesSlice, type StatesSlice } from './slices/states.slice';
import { createPropertiesSlice, type PropertiesSlice } from './slices/properties.slice';
import { createElementsSlice, type ElementsSlice } from './slices/elements.slice';
import { createClipboardSlice, type ClipboardSlice } from './slices/clipboard.slice';
import { createGroupsSlice, type GroupsSlice } from './slices/groups.slice';

export type { EditorProject };

// Стор режется на слайсы по зонам (docs/architecture.md, шаг 6); поля слайса описаны в его файле.
export type EditorState = CameraSlice &
  SelectionSlice &
  SaveSlice &
  VersionsSlice &
  ProjectsSlice &
  ScenesSlice &
  LayoutSlice &
  StatesSlice &
  PropertiesSlice &
  ElementsSlice &
  ClipboardSlice &
  GroupsSlice & {
    rustFrames: FrameSelection;
  };

export const useEditorStore = create<EditorState>()(
  temporal(
    (set, get) => ({
      rustFrames: new Map(),
      ...createCameraSlice(set, get),
      ...createSelectionSlice(set, get),
      ...createSaveSlice(set, get),
      ...createVersionsSlice(set, get),
      ...createProjectsSlice(set, get),
      ...createScenesSlice(set, get),
      ...createLayoutSlice(set, get),
      ...createStatesSlice(set, get),
      ...createPropertiesSlice(set, get),
      ...createElementsSlice(set, get),
      ...createClipboardSlice(set, get),
      ...createGroupsSlice(set, get),
    }),
    {
      limit: 50,
      partialize: (state) => ({
        elements: state.elements,
      }),
      // Пишем в историю ТОЛЬКО когда реально изменился массив elements.
      // Иначе zundo фиксирует снапшот на каждый set() (камера/зум/пан, выделение и т.п.)
      // и стек заполняется «пустыми» дублями — Ctrl+Z приходится жать много раз.
      // Все мутации элементов создают новый массив, поэтому сравнения по ссылке достаточно.
      equality: (a, b) => a.elements === b.elements,
    },
  ),
);

// Общие хелперы (editorStoreInternals) берут стор отсюда — импортировать его сами не могут.
bindEditorStore(useEditorStore);
// getRenderedElement (core/scene) читает активные состояния элементов через эту регистрацию.
bindActiveStateReader(() => useEditorStore.getState().currentComponentStateByElementKey);
// Холст (core/canvas) подписывается на сцену через эту регистрацию (core/scene) — тем же стором.
function useCanvasView<T>(selector: (s: SceneViewState) => T) {
  return useEditorStore((s) => selector(sceneView(s)));
}
bindSceneViewStore(
  Object.assign(useCanvasView, { getState: () => sceneView(useEditorStore.getState()) }),
);
// Права (core/access) читают текущий проект и список проектов через эту регистрацию.
bindCurrentProjectStore(useEditorStore);
// Монитор читает открытый проект и сцену и загружает схемы через эту регистрацию (core/project).
bindOpenSceneStore(useEditorStore);

/**
 * Создаёт стор редактора и тем регистрирует срезы ядра (`bindOpenSceneStore`,
 * `bindCurrentProjectStore`, `bindSceneViewStore`, `bindActiveStateReader`). Регистрация идёт при
 * первом импорте этого модуля; функция — чтобы раздел, которому нужны только срезы ядра (админка
 * через `useOpenScene`), вызвал её явно, а не полагался на чужой импорт. Повторный вызов ничего
 * не делает.
 */
export const ensureEditorStore = () => useEditorStore;

/**
 * Подчищает выделение, когда выделенных элементов больше нет в `elements`.
 *
 * История undo хранит только `elements` (см. partialize), поэтому отмена вставки
 * или дублирования возвращает массив элементов, а `selectedIds` остаются ключами
 * уже несуществующих копий: панель свойств пустела, а кнопки группировки в
 * ToolsPanel оставались активными (они смотрят на `selectedIds.length`).
 *
 * Сам `set` историю не пишет: `equality` сравнивает ссылку на `elements`, а она
 * здесь не меняется.
 */
useEditorStore.subscribe((state, prev) => {
  if (
    state.rustFrames.size &&
    (state.scene?.id !== prev.scene?.id ||
      state.currentProject?.id !== prev.currentProject?.id ||
      state.sceneSource !== prev.sceneSource)
  )
    useEditorStore.setState({ rustFrames: new Map() });
  // Выбор через список фигур, отмена группировки и вставка также меняют
  // уровень редактирования. Корень схемы соответствует уровню null.
  if (
    state.scene?.backend === 'rust' &&
    state.sceneSource === 'draft' &&
    !state.versionPreview &&
    state.selectedIds.length &&
    (state.selectedIds !== prev.selectedIds || state.elements !== prev.elements)
  ) {
    const selected = state.elements.find((e) => e.key === state.selectedIds[0]);
    if (selected) {
      const parent = state.elements.find((e) => e.key === selected.parentKey);
      const active =
        parent?.type === 'group' &&
        (parent.rustShape ||
          (parent.rustDrawing && parent !== state.elements.find((e) => e.rustDrawing)))
          ? parent.key
          : null;
      if (active !== state.activeGroupKey) useEditorStore.setState({ activeGroupKey: active });
    }
  }
  if (state.elements === prev.elements) return;

  // Флаг «есть несохранённые изменения» — здесь же, чтобы не заводить второй
  // подписчик на тот же самый сигнал.
  //
  // Пустой лист без схемы терять нечего: сбросы холста (`setCurrentProject` при открытии
  // редактора, уход в монитор, чужая схема) кладут НОВЫЙ `[]`, а снимка у пустого листа нет —
  // по одной ссылке он выходил «изменённым», и выбор схемы спрашивал «Схема не сохранена»
  // (#10 п. 3). Открытая схема без элементов и нарисованное на пустом листе — по-прежнему правки.
  const dirty =
    state.elements !== editorSession.savedElementsSnapshot &&
    (state.scene != null || state.elements.length > 0);
  if (dirty !== state.isDirty) useEditorStore.setState({ isDirty: dirty });

  if (
    state.rustParent &&
    !state.elements.some((el) => el.key === state.rustParent && el.rustDrawing)
  )
    useEditorStore.setState({ rustParent: undefined });
  if (state.selectedIds.length === 0 && state.activeGroupKey === null) return;

  const keys = new Set(state.elements.map((el) => el.key));
  const nextSelected = state.selectedIds.filter((k) => keys.has(k));
  const activeGone = state.activeGroupKey !== null && !keys.has(state.activeGroupKey);

  if (nextSelected.length === state.selectedIds.length && !activeGone) return;

  useEditorStore.setState({
    selectedIds: nextSelected,
    ...(activeGone ? { activeGroupKey: null } : {}),
  });
});
