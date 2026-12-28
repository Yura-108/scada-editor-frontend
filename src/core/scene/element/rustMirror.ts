import type { DiagramElement } from '../types/editorElement.type';

// Konva и контур выделения используют одну и ту же локальную систему координат.
export function rustMirror(el: DiagramElement) {
  if (!el.explicitShapeText || !('flipX' in el || 'flipY' in el) || (!el.flipX && !el.flipY))
    return;
  return {
    x: el.flipX ? el.w || 80 : 0,
    y: el.flipY ? el.h || 40 : 0,
    sx: el.flipX ? -1 : 1,
    sy: el.flipY ? -1 : 1,
  };
}
