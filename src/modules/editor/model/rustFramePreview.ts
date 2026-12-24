import { replaceRustDrawing, type DiagramElement, type SceneViewState } from '@/core/scene';
import { activeFrame, type FrameSelection } from '../lib/rustFrames';
import type { EditorState } from './editorStore';

// Выбор кадра не является правкой. Проекция нужна только отрисовке и хит-тесту.
// Один массив на все подписки фигур, пока не изменились рисунок или выбор.
const cache = new WeakMap<
  DiagramElement[],
  { selection: FrameSelection; view: DiagramElement[] }
>();
export function previewElements(state: EditorState) {
  const { elements, rustFrames: selection } = state;
  if (
    !selection.size ||
    state.scene?.backend !== 'rust' ||
    state.versionPreview ||
    state.sceneSource !== 'draft'
  )
    return elements;
  const cached = cache.get(elements);
  if (cached?.selection === selection) return cached.view;
  let view = elements;
  for (const el of elements) {
    const c = el.rustDrawing;
    if (!c || !selection.has(el.key)) continue;
    const key = activeFrame(c, el.key, selection)?.key;
    if (key === c.initialFrame) continue;
    view = replaceRustDrawing(view, el.key, { ...c, initialFrame: key });
  }
  cache.set(elements, { selection, view });
  return view;
}
let previous: EditorState | undefined;
let projection: SceneViewState;
export function sceneView(state: EditorState) {
  if (previous !== state) {
    const elements = previewElements(state);
    projection = elements === state.elements ? state : { ...state, elements };
    previous = state;
  }
  return projection;
}
