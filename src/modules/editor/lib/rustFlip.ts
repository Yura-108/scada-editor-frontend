import type { Component } from '@/shared/contracts/rust/Component';
import { RUST_MAX_COORDINATE } from '@/core/scene';
import { bounds, drawingGeometry, turn } from './rustGeometry';
import { editFrameDrawing } from './rustFrames';

export type FlipAxis = 'flipX' | 'flipY';

function coordinate(value: number) {
  if (!Number.isFinite(value) || Math.abs(value) > RUST_MAX_COORDINATE)
    throw Error('Координата фигуры выходит за допустимые пределы.');
  return Math.round(value * 1e9) / 1e9;
}

export function flipDrawing(
  source: Component,
  frame: string | undefined,
  keys: string[],
  axis: FlipAxis,
) {
  const horizontal = axis === 'flipX';
  const selected = new Set(keys);
  const roots = source.drawing.filter((s) => selected.has(s.key));
  if (
    !roots.length ||
    roots.length !== keys.length ||
    roots.some((s) => s.parent !== roots[0].parent)
  )
    throw Error('Выберите фигуры одного уровня.');
  return editFrameDrawing(source, frame, (layout) => {
    const { boxes } = drawingGeometry(layout);
    const area = bounds(keys.map((k) => boxes.get(k)!));
    const children = new Map<string, string[]>();
    const byKey = new Map(layout.drawing.map((s, i) => [s.key, i]));
    for (const s of layout.drawing)
      if (s.parent) {
        const list = children.get(s.parent) ?? [];
        list.push(s.key);
        children.set(s.parent, list);
      }
    // Отражение меняет знак угла. Компенсируем перенос начала координат
    // после разворота локальной оси, чтобы центр выделения остался на месте.
    const queue = keys.map((key) => ({
      key,
      dx: horizontal ? 2 * area.x + area.w : 0,
      dy: horizontal ? 0 : 2 * area.y + area.h,
    }));
    for (const { key, dx, dy } of queue) {
      const i = byKey.get(key)!;
      const s = layout.drawing[i];
      const p = s.props;
      const measured = boxes.get(key)!;
      // Отражение в Konva задано относительно начала модели и её w/h.
      const b = ['line', 'polygon', 'curve', 'text'].includes(s.kind)
        ? { x: p.x ?? 0, y: p.y ?? 0, w: p.w || 80, h: p.h || 40, rotation: measured.rotation }
        : measured;
      const offset = turn(horizontal ? b.w : 0, horizontal ? 0 : b.h, -b.rotation);
      const x = coordinate(dx + (horizontal ? -b.x : b.x) - offset.x);
      const y = coordinate(dy + (horizontal ? b.y : -b.y) - offset.y);
      for (const field of ['x', 'y'] as const) {
        const value = field === 'x' ? x : y;
        if (value === b[field]) continue;
        // Ноль в кадре может переопределять ненулевую координату базы.
        if (value === 0 && !(frame && source.drawing[i].props[field])) delete p[field];
        else p[field] = value;
      }
      if (b.rotation) {
        if (s.kind === 'group' && p.rotation === undefined) p.rotate = -b.rotation;
        else p.rotation = -b.rotation;
      }
      if (s.kind === 'line') {
        for (const field of ['x1', 'x2', 'y1', 'y2'] as const) {
          const value = p[field];
          if (value !== undefined)
            p[field] = coordinate(value + (field.startsWith('x') ? x - b.x : y - b.y));
        }
      }
      if (s.kind !== 'group') {
        // В кадре false отменяет отражение, унаследованное из базы.
        if (p[axis] && !(frame && source.drawing[i].props[axis])) delete p[axis];
        else p[axis] = !p[axis];
        continue;
      }
      // Координаты потомков в документе заданы относительно компонента.
      // Отражаем их в рамке группы, сохраняя редактируемые координаты.
      for (const child of children.get(key) ?? [])
        queue.push({
          key: child,
          dx: horizontal ? x + b.x + b.w : x - b.x,
          dy: horizontal ? y - b.y : y + b.y + b.h,
        });
    }
    return layout;
  });
}
