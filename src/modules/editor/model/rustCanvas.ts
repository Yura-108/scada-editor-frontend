import { flipDrawing, type FlipAxis } from '../lib/rustFlip';
import { activeFrame, editFrameDrawing } from '../lib/rustFrames';
import { previewElements } from './rustFramePreview';
import { toast } from 'sonner';
import { replaceRustDrawing } from '@/core/scene';
import {
  copyDrawing,
  changeDrawing,
  pasteDrawing,
  type DrawingAction,
} from '../lib/rustDrawingActions';
import { editRustNode } from './rustNodes';
import { editorStore } from './editorStoreRef';
import { canEditRustDraft } from './rustEditAccess';

export type RustAction = FlipAxis | DrawingAction | 'copy' | 'paste' | 'undo' | 'redo';
let clipboard:
  | { scene: number; project: number; data: ReturnType<typeof copyDrawing>; offset: number }
  | undefined;

export function runRustAction(action: RustAction, ids?: string[]) {
  const store = editorStore();
  const { scene, currentProject, selectedIds, elements, isSaving } = store.getState();
  if (!canEditRustDraft() || !scene || !currentProject || isSaving) return false;
  if (action === 'undo' || action === 'redo') {
    const history = store.temporal.getState();
    const target = (action === 'undo' ? history.pastStates : history.futureStates).at(-1)?.elements;
    if (!target?.[0] || target[0].key !== elements[0]?.key) return false;
    history[action]();
    return true;
  }
  try {
    const wanted = new Set(ids ?? selectedIds);
    const node =
      wanted.size === 1 &&
      elements.find((e) => wanted.has(e.key) && (e.rustDrawing || e.rustInstance));
    if (node && action !== 'paste') {
      if (typeof action === 'object') return editRustNode(node.key, { place: action });
      if (action === 'delete' || action === 'duplicate') return editRustNode(node.key, action);
      if (action === 'flipX' || action === 'flipY')
        throw Error('Для отражения выберите фигуры рисунка.');
      throw new Error('Для копии компонента используйте Ctrl+D.');
    }
    const refs = elements.filter((e) => wanted.has(e.key) && e.rustShape).map((e) => e.rustShape!);
    if (
      action === 'paste' &&
      (!clipboard || clipboard.scene !== scene.id || clipboard.project !== currentProject.id)
    )
      throw new Error('Сначала скопируйте фигуры в этой схеме.');
    const owner = action === 'paste' ? clipboard?.data.component : refs[0]?.component;
    const parent = elements.find((e) => e.rustDrawing && e.rustDrawing.key === owner);
    if (
      !parent?.rustDrawing ||
      (action !== 'paste' &&
        (wanted.size !== refs.length || refs.some((ref) => ref.component !== owner)))
    )
      throw new Error('Выберите фигуры одного компонента.');
    const source = parent.rustDrawing;
    const keys = refs.map((ref) => ref.shape);
    if (action === 'copy') {
      const selected = source.drawing.filter((s) => keys.includes(s.key));
      if (selected.some((s) => s.parent !== selected[0].parent))
        throw new Error('Выберите фигуры одного уровня.');
      clipboard = {
        scene: scene.id,
        project: currentProject.id,
        data: copyDrawing(source, keys),
        offset: 20,
      };
      return true;
    }
    // Копируем только изменяемую часть компонента, без поддерева, тегов и скриптов.
    const flip = action === 'flipX' || action === 'flipY';
    const component =
      flip || typeof action === 'object'
        ? source
        : {
            ...source,
            drawing: structuredClone(source.drawing),
            frames: structuredClone(source.frames),
          };
    const frame = activeFrame(source, parent.key, store.getState().rustFrames);
    let updated = component;
    let selection = keys;
    if (flip) updated = flipDrawing(source, frame?.key, keys, action);
    else if (typeof action === 'object') {
      const patch = { ...action };
      const visible = previewElements(store.getState());
      updated = editFrameDrawing(source, frame?.key, (visual) => {
        // Все участники выделения имеют одного родителя. Рамка выделения
        // локальна для группы, а transformDrawing работает от начала компонента.
        if (keys.length) {
          const el = visible.find((e) => wanted.has(e.key))!;
          const item = visual.drawing.find((s) => s.key === el.rustShape!.shape)!;
          if (patch.x !== undefined) patch.x += (item.props.x ?? 0) - el.x;
          if (patch.y !== undefined) patch.y += (item.props.y ?? 0) - el.y;
        }
        changeDrawing(visual, keys, patch);
        return visual;
      });
    } else
      selection =
        action === 'paste'
          ? pasteDrawing(component, clipboard!.data, clipboard!.offset)
          : changeDrawing(component, keys, action);
    const next = replaceRustDrawing(elements, parent.key, updated);
    store.setState({
      elements: next,
      selectedIds:
        typeof action === 'object'
          ? selectedIds
          : selection.map((k) => parent.key + '/drawing/' + k),
      pendingPlacement: null,
    });
    if (action === 'paste') clipboard!.offset += 20;
    return true;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Не удалось изменить рисунок');
    return false;
  }
}
