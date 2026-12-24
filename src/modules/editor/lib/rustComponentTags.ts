import type { Component } from '@/shared/contracts/rust/Component';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';
import { acceptsValue } from './rustProperties';
import { buildTag, type ComponentTag, type TagFields } from './rustTagFields';

export type TagEdit =
  | { fields: TagFields }
  | { key: string; move: 1 | -1 }
  | { key: string; remove: true };

function updateReferences(c: Component, old: ComponentTag, next?: ComponentTag) {
  const name = old.name;
  if (next?.name === name && next.valueType === old.valueType) return;
  function replacement() {
    if (!next) throw Error('Тег используется в рисунке. Сначала снимите привязку.');
    return next.name;
  }
  function update(props: ShapeProps, key: string) {
    if (props.source === name) {
      const shape = c.drawing.find((s) => s.key === key);
      if (shape && next && !acceptsValue(shape, next.valueType))
        throw Error('Тип не подходит привязанной фигуре.');
      props.source = replacement();
    }
    if (props.text)
      props.text = props.text.replace(/\{\{|\{([^{}]+)\}/g, (token, n) =>
        n === name ? '{' + replacement() + '}' : token,
      );
    for (const cell of props.cells ?? [])
      if (cell.source?.property === name) cell.source.property = replacement();
    for (const pen of props.trend?.pens ?? [])
      if (pen.property === name) pen.property = replacement();
  }
  if (
    next?.name !== name &&
    (c.bindings.some((b) => b.triggers.includes(name)) ||
      c.reactions.some((r) => r.trigger === name || r.writes.includes(name)))
  )
    throw Error('Сначала измените ссылку в привязке или реакции компонента.');
  for (const shape of c.drawing) update(shape.props, shape.key);
  for (const frame of c.frames) for (const item of frame.overrides) update(item.props, item.shape);
}

export function changeComponentTag(component: Component, edit: TagEdit) {
  const key = 'fields' in edit ? edit.fields.key : edit.key;
  const old = [...component.properties, ...component.internalTags].find((t) => t.key === key);
  if (!old && !('fields' in edit)) throw Error('Тег уже удалён.');
  const c = {
    ...component,
    properties: [...component.properties],
    internalTags: [...component.internalTags],
  };
  if ('move' in edit) {
    const list = old && 'tag' in old ? c.properties : c.internalTags;
    const index = list.findIndex((t) => t.key === key);
    const target = index + edit.move;
    if (list[target]) [list[index], list[target]] = [list[target], list[index]];
    return c;
  }
  const next = 'fields' in edit ? buildTag(component, edit.fields) : undefined;
  if (old) {
    if (next && 'tag' in next !== 'tag' in old) throw Error('Вид тега изменился.');
    c.drawing = structuredClone(component.drawing);
    c.frames = structuredClone(component.frames);
    updateReferences(c, old, next);
  }
  if (!next) {
    c.properties = c.properties.filter((t) => t.key !== key);
    c.internalTags = c.internalTags.filter((t) => t.key !== key);
  } else if ('tag' in next) {
    if (old) c.properties = c.properties.map((p) => (p.key === key ? next : p));
    else c.properties.push(next);
  } else {
    if (old) c.internalTags = c.internalTags.map((t) => (t.key === key ? next : t));
    else c.internalTags.push(next);
  }
  return c;
}
