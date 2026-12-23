import type { Component } from '@/shared/contracts/rust/Component';
import type { Shape } from '@/shared/contracts/rust/Shape';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';

export type Box = { x: number; y: number; w: number; h: number; rotation: number };
export function turn(x: number, y: number, angle: number) {
  const a = (angle * Math.PI) / 180;
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
}
export function geometry(shape: Shape, override?: ShapeProps): Box {
  const p = { ...shape.props, ...override };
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
    target.w <= 0 ||
    target.h <= 0
  )
    throw new Error('Проверьте размер и координаты фигуры.');
  const scaleX = target.w / original.w,
    scaleY = target.h / original.h;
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
    if (x !== before.x) write({ x });
    if (y !== before.y) write({ y });
    if (change.rotation !== undefined && keys.includes(shape.key))
      write({ rotation: target.rotation });
    if (
      shape.kind === 'line' &&
      (scaleX !== 1 || scaleY !== 1 || visual.x1 !== undefined || visual.x2 !== undefined)
    ) {
      const px = (v: number) => x + (v - before.x) * scaleX,
        py = (v: number) => y + (v - before.y) * scaleY;
      write({
        x1: px(visual.x1 ?? before.x),
        y1: py(visual.y1 ?? before.y),
        x2: px(visual.x2 ?? before.x + before.w),
        y2: py(visual.y2 ?? before.y),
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
      if (visual.points)
        write({ points: visual.points.map((n, i) => n * (i % 2 ? scaleY : scaleX)) });
      if (shape.kind === 'text')
        write({
          autoWidth: false,
          fontSize: Math.max(1, Math.round((visual.fontSize ?? 16) * scaleY)),
        });
    }
  }
}
