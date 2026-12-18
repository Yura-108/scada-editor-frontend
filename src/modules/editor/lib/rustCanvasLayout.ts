import { getRenderedElement, sortByZIndex, type DiagramElement } from '@/core/scene';
import { bounds, turn, type Box } from './rustGeometry';
type Point = { x: number; y: number };
export type HandleBox = Box & {
  key: string;
  parentAngle: number;
  localX: number;
  localY: number;
  parent: string | null;
  round: boolean;
  node?: boolean;
};
export const localPoint = (box: Box, p: Point) => turn(p.x - box.x, p.y - box.y, -box.rotation);

// Вложенные компоненты имеют свои начала координат и повороты. Внутри группы
// мышью выбирается сама группа, отдельный элемент доступен через список фигур.
export function canvasLayout(elements: DiagramElement[]) {
  const index = new Map(elements.map((e) => [e.key, e]));
  const result: HandleBox[] = [];
  function visit(el: DiagramElement, origin: Point, angle: number) {
    const view = getRenderedElement(el);
    if (view.visible === false) return;
    const delta = turn(view.x, view.y, angle);
    const x = origin.x + delta.x,
      y = origin.y + delta.y;
    const rotation =
      angle +
      ('groupTransform' in view ? (view.groupTransform?.rotation ?? 0) : (view.rustRotation ?? 0));
    const node = !!el.rustInstance || (!!el.rustDrawing && el !== root);
    if (el.rustShape || node) {
      result.push({
        key: el.key,
        node,
        parent: el.parentKey,
        localX: view.x,
        localY: view.y,
        x,
        y,
        rotation,
        parentAngle: angle,
        w: view.w || 80,
        h: Math.max(view.h || 40, 1),
        round: el.type === 'circle' || el.type === 'arc',
      });
      if (!node) return;
    }
    if (!el.rustDrawing) return;
    const children = [...el.composition, ...el.children]
      .map((key) => index.get(key))
      .filter((e): e is DiagramElement => !!e);
    for (const child of sortByZIndex(children)) visit(child, { x, y }, rotation);
  }
  const root = elements.find((el) => el.rustDrawing);
  if (root) visit(root, { x: 0, y: 0 }, 0);
  return result;
}
export function hitBox(items: HandleBox[], selected: string[], point: Point, zoom: number) {
  const chosen = items.filter((item) => selected.includes(item.key));
  if (chosen.length === 1) {
    const box = chosen[0],
      p = localPoint(box, point);
    if (Math.hypot(p.x - box.w, p.y - box.h) * zoom <= 10) return { box, mode: 'size' } as const;
    if (Math.hypot(p.x - box.w / 2, p.y + 26 / zoom) * zoom <= 10)
      return { box, mode: 'turn' } as const;
    if (box.node && p.x >= 0 && p.y >= 0 && p.x <= box.w && p.y <= box.h)
      return { box, mode: 'move' } as const;
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const box = items[i],
      p = localPoint(box, point);
    const pad = 4 / zoom;
    if (p.x >= -pad && p.y >= -pad && p.x <= box.w + pad && p.y <= box.h + pad)
      return { box, mode: 'move' } as const;
  }
}
export function dragChange(
  box: HandleBox,
  mode: 'move' | 'size' | 'turn',
  start: Point,
  point: Point,
  precise: boolean,
) {
  const step = precise ? 1 : 20;
  const snap = (n: number) => Math.round(n / step) * step;
  if (mode === 'move') {
    const d = turn(point.x - start.x, point.y - start.y, -box.parentAngle);
    return { x: box.localX + snap(d.x), y: box.localY + snap(d.y) };
  }
  if (mode === 'size') {
    const p = localPoint(box, point);
    const w = Math.max(1, snap(p.x));
    return { w, h: box.round ? w : Math.max(1, snap(p.y)) };
  }
  const angle = (p: Point) => (Math.atan2(p.y - box.y, p.x - box.x) * 180) / Math.PI;
  const rotation = box.rotation - box.parentAngle + angle(point) - angle(start);
  return { rotation: (Math.round(rotation / (precise ? 1 : 15)) * (precise ? 1 : 15)) % 360 };
}
export function selectionBox(boxes: HandleBox[]) {
  return bounds(
    boxes.map((b) => ({ ...b, x: b.localX, y: b.localY, rotation: b.rotation - b.parentAngle })),
  );
}
