import type { Component } from '@/shared/contracts/rust/Component';
import type { Shape } from '@/shared/contracts/rust/Shape';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';
import type { GestureKind } from '@/shared/contracts/rust/GestureKind';
import type { UiAction } from '@/shared/contracts/rust/UiAction';
import type { ValueType } from '@/shared/contracts/rust/ValueType';
import { NAME_MAX_CHARS, PATH_MAX_CHARS, TEXT_MAX_CHARS } from '@/shared/contracts/rust/constants';
import { createUuid } from '@/shared/lib/createUuid';

type Style = Pick<
  ShapeProps,
  | 'color'
  | 'bg'
  | 'strokeColor'
  | 'strokeWidth'
  | 'textColor'
  | 'text'
  | 'fontSize'
  | 'bold'
  | 'fontFamily'
  | 'align'
  | 'autoWidth'
  | 'opacity'
  | 'backgroundColor'
  | 'rx'
  | 'strokeDasharray'
  | 'barColor'
  | 'gridColor'
  | 'headerColor'
  | 'arrowStart'
  | 'arrowEnd'
  | 'arcClosed'
>;
export type PropertyEdit =
  | { style: Style }
  | { source: string; tag?: { path: string; valueType: ValueType } }
  | { on: GestureKind; run?: UiAction };

export const hasCaption = (s: Shape) =>
  ['text', 'rectangle', 'circle', 'checkbox', 'button', 'toggle'].includes(s.kind);
export const hasValue = (s: Shape) =>
  ['gauge', 'slider', 'progressBar', 'checkbox', 'button', 'toggle', 'dropdown', 'input'].includes(
    s.kind,
  );

export function initialProps(c: Component, s: Shape) {
  return c.frames.find((f) => f.key === c.initialFrame)?.overrides.find((o) => o.shape === s.key)
    ?.props;
}

export function acceptsValue(s: Shape, type: ValueType) {
  if (['checkbox', 'button', 'toggle'].includes(s.kind)) return type === 'bool';
  if (['gauge', 'slider', 'progressBar'].includes(s.kind))
    return type === 'float' || type === 'int';
  return true;
}

function bind(c: Component, s: Shape, edit: Extract<PropertyEdit, { source: string }>) {
  const { source, tag } = edit;
  if (!source) {
    delete s.props.source;
    return;
  }
  if (tag) {
    const { path, valueType } = tag;
    if (
      !source.trim() ||
      source.length > NAME_MAX_CHARS ||
      /^[\s$]|[.{}\/\\\u0000-\u001f]|\s$/.test(source)
    )
      throw new Error('Проверьте имя свойства. Укажите один сегмент без точек и скобок.');
    if (
      !path ||
      path.length > PATH_MAX_CHARS ||
      path.split('.').some((p) => !p.trim() || p !== p.trim())
    )
      throw new Error('Укажите полный путь канала через точку.');
    if (
      [...c.properties, ...c.internalTags, ...c.links].some((p) => p.name === source) ||
      c.children.some(
        (child) =>
          'component' in child && child.component.device && child.component.name === source,
      )
    )
      throw new Error(
        'Имя уже занято в компоненте. Выберите существующее свойство или другое имя.',
      );
    c.properties = [
      ...c.properties,
      { name: source, key: createUuid(), tag: { absolute: path }, valueType },
    ];
  }
  const property = [...c.properties, ...c.internalTags].find((p) => p.name === source);
  if (!property || !acceptsValue(s, property.valueType))
    throw new Error('Выберите тег подходящего типа.');
  if (hasValue(s)) s.props.source = source;
  else if (hasCaption(s)) {
    const props = initialProps(c, s);
    const target = props?.text !== undefined ? props : s.props;
    const text = target.text ?? '';
    const token = '{' + source + '}';
    if (!text.replaceAll('{{', '').includes(token)) target.text = text ? text + ' ' + token : token;
    if ((target.text?.length ?? 0) > TEXT_MAX_CHARS) throw new Error('Подпись слишком длинная.');
  } else throw new Error('Фигура не поддерживает привязку значения.');
}

export function editProperty(original: Component, key: string, edit: PropertyEdit): Component {
  const c = { ...original, drawing: [...original.drawing] };
  const index = c.drawing.findIndex((s) => s.key === key);
  if (index < 0) throw new Error('Фигура удалена.');
  if ('on' in edit) {
    const { on, run } = edit;
    if (run?.kind === 'action' && !c.actions.some((a) => a.key === run.action))
      throw new Error('Действие отсутствует в компоненте.');
    const existing = c.gestures.find((g) => g.on === on);
    if (!run) c.gestures = c.gestures.filter((g) => g.on !== on);
    else if (existing) c.gestures = c.gestures.map((g) => (g === existing ? { on, run } : g));
    else c.gestures = [...c.gestures, { on, run }];
    return c;
  }
  const old = c.drawing[index];
  const s = { ...old, props: { ...old.props } };
  c.drawing[index] = s;
  if (initialProps(c, s)) c.frames = structuredClone(c.frames);
  if ('style' in edit && (edit.style.text?.length ?? 0) > TEXT_MAX_CHARS)
    throw new Error('Подпись слишком длинная.');
  if ('source' in edit) bind(c, s, edit);
  else {
    const frame = initialProps(c, s);
    for (const [field, value] of Object.entries(edit.style)) {
      const props = frame && Object.hasOwn(frame, field) ? frame : s.props;
      Object.assign(props, { [field]: value });
    }
  }
  return c;
}
