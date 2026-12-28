import type { Component } from '@/shared/contracts/rust/Component';
import {
  bounds,
  descendants,
  drawingGeometry,
  turn,
  transformDrawing,
  type Box,
} from './rustGeometry';
import { transformLayouts } from './rustFrames';
import { payload } from './rustNodes';

export type LayerAction = 'front' | 'back' | { group: string | null };

export function groupTargets(c: Component, keys: string[]) {
  const excluded = descendants(c.drawing, keys);
  const parent = c.drawing.find((s) => s.key === keys[0])?.parent;
  return c.drawing.filter((s) => s.kind === 'group' && s.key !== parent && !excluded.has(s.key));
}

// Рамка растёт без масштабирования рисунка. При сдвиге центра поворота
// компенсируем разницу между локальным и мировым смещением у потомков.
function expand(layout: Component, key: string) {
  const group = layout.drawing.find((s) => s.key === key)!;
  const { boxes } = drawingGeometry(layout);
  const g = boxes.get(key)!;
  const children = layout.drawing.filter((s) => s.parent === key).map((s) => boxes.get(s.key)!);
  const b = bounds([{ ...g, rotation: 0 }, ...children]);
  const offset = turn(b.x - g.x, b.y - g.y, g.rotation);
  const x = g.x + offset.x,
    y = g.y + offset.y;
  if (x !== b.x || y !== b.y)
    transformDrawing(layout, [key], { x: g.x + x - b.x, y: g.y + y - b.y });
  Object.assign(group.props, { x, y, w: b.w, h: b.h });
}
function move(layout: Component, keys: string[], parent: string | undefined) {
  const shapes = new Map(layout.drawing.map((s) => [s.key, s]));
  const { boxes } = drawingGeometry(layout);
  function chain(id?: string) {
    const path: string[] = [];
    while (id) {
      if (path.includes(id)) throw Error('Циклическая вложенность групп.');
      path.push(id);
      id = shapes.get(id)?.parent;
    }
    return path;
  }
  const from = chain(shapes.get(keys[0])!.parent);
  const to = chain(parent);
  function rotate(b: Box, id: string, sign: number) {
    const g = boxes.get(id)!;
    const angle = sign * g.rotation;
    const p = turn(b.x - g.x, b.y - g.y, angle);
    return { ...b, x: g.x + p.x, y: g.y + p.y, rotation: b.rotation + angle };
  }
  // Поддеревья соседей не пересекаются. Обходим только их, чтобы при
  // массовом переносе не пересчитывать весь рисунок для каждой фигуры.
  const children = new Map<string, typeof layout.drawing>();
  for (const s of layout.drawing)
    if (s.parent) {
      const list = children.get(s.parent) ?? [];
      list.push(s);
      children.set(s.parent, list);
    }
  const inverse = [...to].reverse();
  for (const key of keys) {
    const world = from.reduce((b, id) => rotate(b, id, 1), boxes.get(key)!);
    const { x, y, rotation } = inverse.reduce((b, id) => rotate(b, id, -1), world);
    const shape = shapes.get(key)!;
    const drawing = [shape];
    for (const s of drawing) drawing.push(...(children.get(s.key) ?? []));
    transformDrawing({ ...layout, drawing }, [key], { x, y, rotation });
    if (parent) shape.parent = parent;
    else delete shape.parent;
  }
  for (const id of to) expand(layout, id);
}

export function changeLayer(c: Component, keys: string[], node: boolean, action: LayerAction) {
  const ids = new Set(keys);
  const selected = c.drawing.filter((s) => !node && ids.has(s.key));
  const parent = selected[0]?.parent;
  if (
    !keys.length ||
    (node
      ? keys.length !== 1 || !c.children.some((n) => payload(n).key === keys[0])
      : selected.length !== keys.length || selected.some((s) => s.parent !== parent))
  )
    throw Error('Выберите элементы одного уровня.');
  if (typeof action === 'object') {
    const target = action.group;
    if (node || (target === null ? !parent : !groupTargets(c, keys).some((s) => s.key === target)))
      throw Error('Выберите другую группу этого компонента.');
    transformLayouts(c, (layout) => move(layout, keys, target ?? undefined));
    return;
  }
  const siblings = c.drawing
    .filter((s) => s.parent === parent)
    .map((s) => ({ props: s.props, chosen: !node && ids.has(s.key) }));
  if (!parent)
    for (const child of c.children) {
      const props = payload(child);
      siblings.push({ props, chosen: node && ids.has(props.key) });
    }
  // Одинаковый zIndex разрешается порядком рисунка, затем дочерних узлов.
  siblings.sort((a, b) => (a.props.zIndex ?? 0) - (b.props.zIndex ?? 0));
  const chosen = siblings.filter((s) => s.chosen);
  const rest = siblings.filter((s) => !s.chosen);
  if (!rest.length) return;
  const front = action === 'front';
  const edge = (front ? rest.at(-1)! : rest[0]).props.zIndex ?? 0;
  const start = front ? edge + 1 : edge - chosen.length;
  if (start < -2147483648 || start + chosen.length - 1 > 2147483647) {
    const sorted = front ? [...rest, ...chosen] : [...chosen, ...rest];
    sorted.forEach((s, i) => (s.props.zIndex = i));
  } else chosen.forEach((s, i) => (s.props.zIndex = start + i));
}
