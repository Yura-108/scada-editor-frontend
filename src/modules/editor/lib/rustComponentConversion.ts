import isEqual from 'lodash/isEqual';
import type { Component } from '@/shared/contracts/rust/Component';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';
import type { TemplateDocument } from '@/shared/contracts/rust/TemplateDocument';
import { FRAMES_MAX, MODEL_FORMAT_VERSION, SHAPES_MAX } from '@/shared/contracts/rust/constants';
import { createUuid } from '@/shared/lib/createUuid';
import { bounds, descendants, geometry, turn } from './rustGeometry';
import { checkTagName } from './rustTagFields';
import { RUST_MAX_COORDINATE } from '@/core/scene';

// Координаты всех фигур, включая членов групп, отсчитываются от компонента.
// points локальны для фигуры, концы линии заданы в координатах компонента.
function translate(c: Component, dx: number, dy: number) {
  function move(p: ShapeProps, base: boolean) {
    for (const axis of ['x', 'y', 'x1', 'y1', 'x2', 'y2'] as const) {
      if (p[axis] === undefined && !(base && (axis === 'x' || axis === 'y'))) continue;
      const n = (p[axis] ?? 0) + (axis.startsWith('x') ? dx : dy);
      if (!Number.isFinite(n) || Math.abs(n) > RUST_MAX_COORDINATE)
        throw Error('Координата фигуры выходит за допустимые пределы.');
      p[axis] = n;
    }
  }
  for (const s of c.drawing) move(s.props, true);
  for (const f of c.frames) for (const o of f.overrides) move(o.props, false);
}

function referencedProperties(parent: Component, child: Component) {
  const names = new Set<string>();
  function collect(p: ShapeProps) {
    if (p.source) names.add(p.source);
    for (const m of p.text?.matchAll(/\{\{|\{([^{}]+)\}/g) ?? []) if (m[1]) names.add(m[1]);
    for (const cell of p.cells ?? []) if (cell.source) names.add(cell.source.property);
    for (const pen of p.trend?.pens ?? []) names.add(pen.property);
  }
  for (const s of child.drawing) collect(s.props);
  for (const f of child.frames) for (const o of f.overrides) collect(o.props);
  if (parent.internalTags.some((t) => names.has(t.name)))
    throw Error('Выбранные фигуры используют внутренний тег родителя. Сначала снимите привязку.');
  return parent.properties
    .filter((t) => names.has(t.name))
    .map((t) => ({ ...t, key: createUuid() }));
}

export function emptyComponent(parent: Component, place: Component['place']): Component {
  const names = new Set(
    parent.children.flatMap((n) => ('component' in n ? [n.component.name] : [])),
  );
  let name = 'Компонент';
  for (let i = 2; names.has(name); i++) name = 'Компонент ' + i;
  return {
    name,
    key: createUuid(),
    place,
    drawing: [],
    children: [],
    properties: [],
    internalTags: [],
    links: [],
    actions: [],
    reactions: [],
    bindings: [],
    gestures: [],
    frames: [],
  };
}

// Работает на отдельном снимке дерева, который будет опубликован одним шагом отмены.
export function extractComponent(parent: Component, keys: string[]) {
  const wanted = new Set(keys);
  const selected = parent.drawing.filter((s) => wanted.has(s.key));
  if (
    !keys.length ||
    selected.length !== keys.length ||
    selected.some((s) => s.parent !== undefined)
  )
    throw Error('Выберите фигуры верхнего уровня одного компонента или группу целиком.');
  const ids = descendants(parent.drawing, keys);
  if (parent.bindings.some((b) => /\bsetProp\s*\(/.test(b.code)))
    throw Error('Проверьте привязки setProp родителя. Перенос фигур может нарушить их работу.');
  const { x, y, w, h } = bounds(selected.map((s) => geometry(s)));
  const child = emptyComponent(parent, { x, y, w: Math.max(w, 1), h: Math.max(h, 1) });
  child.drawing = parent.drawing.filter((s) => ids.has(s.key));
  const frames = parent.frames.map((f) => ({
    ...f,
    overrides: f.overrides.filter((o) => ids.has(o.shape)),
  }));
  if (frames.some((f) => f.overrides.length)) {
    if (parent.bindings.some((b) => /\bsetState\s*\(/.test(b.code)))
      throw Error('Кадрами выбранных фигур управляет скрипт родителя. Проверьте вызовы setState.');
    child.frames = frames;
    if (parent.initialFrame) child.initialFrame = parent.initialFrame;
  }
  child.properties = referencedProperties(parent, child);
  translate(child, -x, -y);
  parent.drawing = parent.drawing.filter((s) => !ids.has(s.key));
  for (const f of parent.frames) f.overrides = f.overrides.filter((o) => !ids.has(o.shape));
  parent.children.push({ component: child });
  return child;
}

function mergeFrames(parent: Component, child: Component) {
  if (!child.frames.length) return;
  const initial = (c: Component) => c.frames.find((f) => f.key === c.initialFrame)?.name;
  if (parent.frames.length && initial(parent) !== initial(child))
    throw Error('Согласуйте начальные кадры родителя и компонента.');
  for (const frame of child.frames) {
    const existing = parent.frames.find((f) => f.name === frame.name);
    if (existing) existing.overrides.push(...frame.overrides);
    else {
      if (parent.frames.length >= FRAMES_MAX) throw Error('Превышено число кадров.');
      if (parent.frames.some((f) => f.key === frame.key)) frame.key = createUuid();
      parent.frames.push(frame);
    }
  }
}

// Пустую обёртку можно снять вместе с переносом её дочерних узлов.
// При наличии своего адресного пространства дети зависят от него.
function liftChildren(parent: Component, c: Component) {
  if (!c.children.length) return;
  if (
    c.properties.length ||
    c.children.some((n) => ('component' in n ? n.component : n.instance).device)
  )
    throw Error('Сначала переместите вложенные компоненты с привязками к родителю.');
  for (const n of c.children) {
    const data = 'component' in n ? n.component : n.instance;
    const angle = c.place.rotation ?? 0;
    const p = turn(data.place.x, data.place.y, angle);
    data.place.x = c.place.x + p.x;
    data.place.y = c.place.y + p.y;
    if (angle) data.place.rotation = (data.place.rotation ?? 0) + angle;
  }
  parent.children.push(...c.children);
}

export function unpackComponent(parent: Component, key: string) {
  const node = parent.children.find((n) => 'component' in n && n.component.key === key);
  if (!node || !('component' in node)) throw Error('Выберите вложенный компонент.');
  const c = node.component;
  if (
    c.device ||
    c.monitorMenu ||
    c.links.length ||
    c.bindings.length ||
    c.actions.length ||
    c.reactions.length ||
    c.gestures.length ||
    c.internalTags.length
  )
    throw Error(
      'Разбор затронет устройство, теги или поведение компонента. Сначала перенесите эти настройки вручную.',
    );
  if (!c.drawing.length && !c.children.length) throw Error('В компоненте нет фигур для разбора.');
  liftChildren(parent, c);
  for (const property of c.properties) {
    const existing = parent.properties.find((p) => p.name === property.name);
    if (existing) {
      if (!isEqual({ ...property, key: existing.key }, existing))
        throw Error('У родителя другое свойство «' + property.name + '».');
    } else {
      checkTagName(parent, property.name);
      parent.properties.push({ ...property, key: createUuid() });
    }
  }
  const names = new Set(parent.drawing.map((s) => s.name).filter(Boolean));
  const ids = new Set(parent.drawing.map((s) => s.key));
  const remap = new Map<string, string>();
  for (const s of c.drawing) {
    if (s.name && names.has(s.name))
      throw Error('У родителя уже есть фигура «' + s.name + '». Измените имя перед разбором.');
    if (ids.has(s.key)) remap.set(s.key, createUuid());
  }
  const mapped = (id: string) => remap.get(id) ?? id;
  for (const s of c.drawing) {
    s.key = mapped(s.key);
    if (s.parent) s.parent = mapped(s.parent);
  }
  for (const f of c.frames) for (const o of f.overrides) o.shape = mapped(o.shape);
  const { x, y, w, h, rotation } = c.place;
  translate(c, x, y);
  if (c.drawing.length && (rotation || c.zIndex !== undefined)) {
    const group = createUuid();
    for (const s of c.drawing) if (!s.parent) s.parent = group;
    c.drawing.push({
      key: group,
      kind: 'group',
      props: { x, y, w, h, rotation, zIndex: c.zIndex },
    });
  }
  if (parent.drawing.length + c.drawing.length > SHAPES_MAX)
    throw Error('Превышено допустимое число фигур.');
  if (!parent.frames.length && c.initialFrame) parent.initialFrame = c.initialFrame;
  mergeFrames(parent, c);
  parent.drawing.push(...c.drawing);
  parent.children = parent.children.filter((n) => n !== node);
  return c.drawing.filter((s) => !s.parent).map((s) => s.key);
}

export function componentTemplate(component: Component, name: string): TemplateDocument {
  const root = structuredClone(component);
  delete root.device;
  delete root.detachedFrom;
  delete root.zIndex;
  root.place = { x: 0, y: 0, w: component.place.w, h: component.place.h };
  return { v: MODEL_FORMAT_VERSION, name: name.trim(), params: [], root };
}
