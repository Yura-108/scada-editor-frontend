import { transformLayouts } from './rustFrames';
import type { Component } from '@/shared/contracts/rust/Component';
import type { Shape } from '@/shared/contracts/rust/Shape';
import { createUuid } from '@/shared/lib/createUuid';
import {
  bounds,
  descendants,
  drawingGeometry,
  turn,
  transformDrawing,
  type Box,
} from './rustGeometry';

export type DrawingAction = 'delete' | 'group' | 'ungroup' | 'duplicate' | Partial<Box>;
export function copyDrawing(source: Component, keys: string[]) {
  const all = descendants(source.drawing, keys);
  return {
    keys,
    component: source.key,
    shapes: source.drawing.filter((s) => all.has(s.key)),
    frames: source.frames.map((f) => ({
      ...f,
      overrides: f.overrides.filter((o) => all.has(o.shape)),
    })),
  };
}
export function pasteDrawing(
  component: Component,
  copy: ReturnType<typeof copyDrawing>,
  offset = 20,
) {
  if (copy.component !== component.key) throw new Error('Выберите исходный компонент для вставки.');
  const ids = new Map(copy.shapes.map((s) => [s.key, createUuid()]));
  const names = new Set(component.drawing.map((s) => s.name));
  for (const shape of structuredClone(copy.shapes)) {
    shape.key = ids.get(shape.key)!;
    if (shape.parent) {
      if (ids.has(shape.parent)) shape.parent = ids.get(shape.parent);
      else if (!component.drawing.some((s) => s.key === shape.parent))
        throw new Error('Исходная группа удалена.');
    }
    if (shape.name) {
      const base = shape.name;
      for (let i = 2; names.has(shape.name); i++) shape.name = base + ' ' + i;
      names.add(shape.name);
    }
    component.drawing.push(shape);
  }
  for (const frame of component.frames) {
    const original = copy.frames.find((f) => f.key === frame.key);
    for (const o of original?.overrides ?? [])
      frame.overrides.push({ shape: ids.get(o.shape)!, props: structuredClone(o.props) });
  }
  const keys = copy.keys.map((k) => ids.get(k)!);
  transformLayouts(component, (layout) => {
    const { boxes } = drawingGeometry(layout);
    const origin = keys.length === 1 ? boxes.get(keys[0])! : bounds(keys.map((k) => boxes.get(k)!));
    transformDrawing(layout, keys, { x: origin.x + offset, y: origin.y + offset });
  });
  return keys;
}

function remove(component: Component, keys: Set<string>) {
  component.drawing = component.drawing.filter((s) => !keys.has(s.key));
  for (const f of component.frames) f.overrides = f.overrides.filter((o) => !keys.has(o.shape));
}

function dissolve(component: Component, group: Shape) {
  if (group.kind !== 'group') throw new Error('Выберите группу фигур.');
  const keys = component.drawing.filter((s) => s.parent === group.key).map((s) => s.key);
  const rotated = component.frames.some((f) =>
    f.overrides.some(
      (o) =>
        o.shape === group.key && (o.props.rotation !== undefined || o.props.rotate !== undefined),
    ),
  );
  transformLayouts(component, (component) => {
    const { boxes } = drawingGeometry(component);
    const origin = boxes.get(group.key)!;
    const children = component.drawing.filter((s) => s.parent === group.key);
    for (const child of children) {
      const b = boxes.get(child.key)!;
      if (origin.rotation || rotated) {
        const p = turn(b.x - origin.x, b.y - origin.y, origin.rotation);
        transformDrawing(component, [child.key], {
          x: origin.x + p.x,
          y: origin.y + p.y,
          rotation: b.rotation + origin.rotation,
        });
      }
      if (group.parent) child.parent = group.parent;
      else delete child.parent;
    }
    remove(component, new Set([group.key]));
  });
  return keys;
}

export function changeDrawing(component: Component, keys: string[], action: DrawingAction) {
  if (!keys.length) throw new Error('Выберите фигуру.');
  const ids = new Set(keys);
  const selected = component.drawing.filter((s) => ids.has(s.key));
  if (selected.length !== keys.length || selected.some((s) => s.parent !== selected[0].parent))
    throw new Error('Выберите фигуры одного уровня в одном компоненте.');
  if (action === 'delete') {
    remove(component, descendants(component.drawing, keys));
    return [];
  }
  if (action === 'duplicate') return pasteDrawing(component, copyDrawing(component, keys));
  if (action === 'ungroup') {
    if (keys.length !== 1) throw new Error('Выберите одну группу.');
    return dissolve(component, selected[0]);
  }
  if (action === 'group') {
    if (keys.length < 2) throw new Error('Выберите минимум две фигуры.');
    const key = createUuid();
    transformLayouts(component, (layout) => {
      const { boxes } = drawingGeometry(layout);
      const props = bounds(keys.map((k) => boxes.get(k)!));
      const group: Shape = { key, kind: 'group', name: 'Группа', props };
      if (selected[0].parent) group.parent = selected[0].parent;
      for (const s of layout.drawing) if (ids.has(s.key)) s.parent = key;
      layout.drawing.push(group);
    });
    return [key];
  }
  transformDrawing(component, keys, action);
  return keys;
}
