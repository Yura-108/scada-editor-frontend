import {
  renderedLeafBounds,
  parseCurvePoints,
  rustMirror,
  shapeElement,
  type DiagramElement,
} from '@/core/scene';
import { rustPolygonPoints } from './rustAppearance';
import type { Component } from '@/shared/contracts/rust/Component';
import type { Shape } from '@/shared/contracts/rust/Shape';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';

export type Box = { x: number; y: number; w: number; h: number; rotation: number };
export function turn(x: number, y: number, angle: number) {
  const a = (angle * Math.PI) / 180;
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
}
const defaults = new Map<string, never>();

// Рамка в координатах родителя. Отступ до начала рисунка поворачивается
// вместе с фигурой, родительские преобразования применяет canvasLayout.
export function measuredBox(view: DiagramElement): Box | undefined {
  if (
    view.type !== 'line' &&
    view.type !== 'polygon' &&
    view.type !== 'curve' &&
    view.type !== 'text'
  )
    return;
  if (view.type === 'text' && !view.text) return;
  const points =
    view.type === 'polygon'
      ? rustPolygonPoints(view)
      : view.type === 'curve'
        ? parseCurvePoints(view.points)
        : undefined;
  const b = renderedLeafBounds(points && points !== view.points ? { ...view, points } : view);
  const mirror = rustMirror(view);
  const dx = mirror?.sx === -1 ? mirror.x - (b.maxX - view.x) : b.minX - view.x;
  const dy = mirror?.sy === -1 ? mirror.y - (b.maxY - view.y) : b.minY - view.y;
  const rotation = view.rustRotation ?? 0;
  const offset = turn(dx, dy, rotation);
  return {
    x: view.x + offset.x,
    y: view.y + offset.y,
    w: b.maxX - b.minX,
    h: b.maxY - b.minY,
    rotation,
  };
}

export function geometry(shape: Shape, override?: ShapeProps): Box {
  const p = { ...shape.props, ...override };
  if (['line', 'polygon', 'curve', 'text'].includes(shape.kind)) {
    const box = measuredBox(shapeElement(shape, p, shape.key, '', undefined, defaults));
    if (box) return box;
  }
  const size = p.radius ? 2 * p.radius : undefined;
  return {
    x: p.x ?? 0,
    y: p.y ?? 0,
    w: p.w || size || 80,
    h: p.h || size || 40,
    rotation: p.rotation ?? (shape.kind === 'group' ? p.rotate : 0) ?? 0,
  };
}

export function drawingGeometry(component: Component) {
  const frame = component.frames.find((f) => f.key === component.initialFrame);
  const overrides = new Map(frame?.overrides.map((o) => [o.shape, o.props]));
  const boxes = new Map(component.drawing.map((s) => [s.key, geometry(s, overrides.get(s.key))]));
  return { boxes, overrides };
}

export function bounds(boxes: Box[]) {
  const points = boxes.flatMap((b) =>
    [
      [0, 0],
      [0, b.h],
      [b.w, 0],
      [b.w, b.h],
    ].map(([x, y]) => {
      const p = turn(x, y, b.rotation);
      return { x: b.x + p.x, y: b.y + p.y };
    }),
  );
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, rotation: 0 };
}

export function descendants(shapes: Shape[], keys: string[]) {
  const result = new Set(keys);
  const children = new Map<string, string[]>();
  for (const s of shapes)
    if (s.parent) {
      const siblings = children.get(s.parent) ?? [];
      siblings.push(s.key);
      children.set(s.parent, siblings);
    }
  for (const key of result) for (const child of children.get(key) ?? []) result.add(child);
  return result;
}

// База и отличия начального кадра остаются разделены. Координаты детей в JSON
// заданы от компонента, поэтому перенос группы меняет и координаты потомков.
export function transformDrawing(component: Component, keys: string[], change: Partial<Box>) {
  const { boxes, overrides } = drawingGeometry(component);
  const selected = keys.map((k) => boxes.get(k)!);
  const original = keys.length === 1 ? selected[0] : bounds(selected);
  const target = { ...original, ...change };
  if (
    !Object.values(target).every((n) => Number.isFinite(n) && Math.abs(n) <= 1e7) ||
    target.w < 0 ||
    target.h < 0 ||
    (target.w === 0) !== (original.w === 0) ||
    (target.h === 0) !== (original.h === 0)
  )
    throw new Error('Проверьте размер и координаты фигуры.');
  const scaleX = original.w ? target.w / original.w : 1,
    scaleY = original.h ? target.h / original.h : 1;
  const affected = descendants(component.drawing, keys);
  for (const shape of component.drawing) {
    if (!affected.has(shape.key)) continue;
    const before = boxes.get(shape.key)!;
    const override = overrides.get(shape.key);
    const visual = { ...shape.props, ...override };
    const write = (patch: ShapeProps) => {
      for (const [field, value] of Object.entries(patch)) {
        if (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > 1e7))
          throw new Error('Превышен предел координат.');
        const owner = override && Object.hasOwn(override, field) ? override : shape.props;
        Object.assign(owner, { [field]: value });
      }
    };
    const x = target.x + (before.x - original.x) * scaleX;
    const y = target.y + (before.y - original.y) * scaleY;
    const w = before.w * scaleX,
      h = before.h * scaleY;
    // Масштабируем и смещение опорной точки. У линии она часто находится в середине.
    const ox = visual.x ?? 0,
      oy = visual.y ?? 0;
    const shift = turn(ox - before.x, oy - before.y, -before.rotation);
    // При отражении Konva использует ширину и высоту модели как смещение.
    const mx = visual.flipX ? (visual.w || 80) * scaleX - (w || 80) : 0;
    const my = visual.flipY ? (visual.h || 40) * scaleY - (h || 40) : 0;
    const delta = turn(shift.x * scaleX + mx, shift.y * scaleY + my, before.rotation);
    const nx = scaleX === 1 && scaleY === 1 ? ox + (x - before.x) : x + delta.x;
    const ny = scaleX === 1 && scaleY === 1 ? oy + (y - before.y) : y + delta.y;
    if (nx !== ox) write({ x: nx });
    if (ny !== oy) write({ y: ny });
    if (change.rotation !== undefined && keys.includes(shape.key))
      write({ rotation: target.rotation });
    if (
      shape.kind === 'line' &&
      (scaleX !== 1 ||
        scaleY !== 1 ||
        visual.x1 !== undefined ||
        visual.x2 !== undefined ||
        visual.y1 !== undefined ||
        visual.y2 !== undefined)
    ) {
      const px = (v: number) => nx + (v - ox) * scaleX,
        py = (v: number) => ny + (v - oy) * scaleY;
      write({
        x1: px(visual.x1 ?? ox),
        y1: py(visual.y1 ?? oy),
        x2: px(visual.x2 ?? ox + 80),
        y2: py(visual.y2 ?? oy),
      });
    }
    if (scaleX === 1 && scaleY === 1) continue;
    if (shape.kind === 'circle' || shape.kind === 'arc') {
      const size = scaleX === 1 ? h : w;
      write({
        w: size,
        h: size,
        radius: size / 2,
        ...(visual.innerRadius !== undefined && {
          innerRadius: (visual.innerRadius * size) / before.w,
        }),
      });
    } else {
      write({ w, h });
      const points =
        shape.kind === 'polygon'
          ? rustPolygonPoints(visual)
          : shape.kind === 'curve'
            ? parseCurvePoints(visual.points)
            : visual.points;
      if (points) write({ points: points.map((n, i) => n * (i % 2 ? scaleY : scaleX)) });
      if (shape.kind === 'text')
        write({
          autoWidth: false,
          fontSize: Math.max(1, Math.round((visual.fontSize ?? 16) * scaleY)),
        });
    }
  }
}
