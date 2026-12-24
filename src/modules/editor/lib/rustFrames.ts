import isEqual from 'lodash/isEqual';
import type { Component } from '@/shared/contracts/rust/Component';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';
import { FRAMES_MAX } from '@/shared/contracts/rust/constants';
import { validName } from './rustTagFields';
import { createUuid } from '@/shared/lib/createUuid';

export type FrameSelection = ReadonlyMap<string, string | null>;
export function activeFrame(c: Component, id: string, selection: FrameSelection) {
  const key = selection.get(id);
  if (key === null) return undefined;
  return c.frames.find((f) => f.key === key) ?? c.frames.find((f) => f.key === c.initialFrame);
}
export type FrameEdit =
  | { add: string }
  | { rename: string; key: string }
  | { remove: string }
  | { initial: string | null }
  | { reset: string; shape: string };
export function changeFrame(c: Component, edit: FrameEdit): Component {
  const next = { ...c };
  if ('add' in edit || 'rename' in edit) {
    const name = ('add' in edit ? edit.add : edit.rename).trim();
    if (
      !validName(name) ||
      c.frames.some((f) => f.name === name && (!('key' in edit) || f.key !== edit.key))
    )
      throw Error('Введите уникальное имя кадра без точек и скобок.');
    if ('add' in edit) {
      if (c.frames.length >= FRAMES_MAX) throw Error('Допустимо до ' + FRAMES_MAX + ' кадров.');
      next.frames = [...c.frames, { key: createUuid(), name, overrides: [] }];
    } else next.frames = c.frames.map((f) => (f.key === edit.key ? { ...f, name } : f));
  } else if ('remove' in edit) {
    next.frames = c.frames.filter((f) => f.key !== edit.remove);
    if (c.initialFrame === edit.remove) delete next.initialFrame;
  } else if ('initial' in edit) {
    if (edit.initial === null) delete next.initialFrame;
    else if (c.frames.some((f) => f.key === edit.initial)) next.initialFrame = edit.initial;
    else throw Error('Кадр отсутствует.');
  } else {
    next.frames = c.frames.map((f) =>
      f.key === edit.reset
        ? { ...f, overrides: f.overrides.filter((o) => o.shape !== edit.shape) }
        : f,
    );
  }
  return next;
}

function materialize(c: Component, byShape: Map<string, ShapeProps>) {
  const visual = {
    ...c,
    frames: [],
    drawing: c.drawing.map((s) => ({ ...s, props: { ...s.props, ...byShape.get(s.key) } })),
  };
  delete visual.initialFrame;
  return visual;
}

function differences(props: ShapeProps, base: ShapeProps) {
  return Object.fromEntries(
    Object.entries(props).filter(
      ([field, value]) => !isEqual(value, base[field as keyof ShapeProps]),
    ),
  );
}

// Структурные операции меняют общий рисунок. Пересчитываем геометрию каждого
// кадра в его координатах, иначе поворот группы из одного кадра попадёт во все.
export function transformLayouts(c: Component, change: (layout: Component) => void) {
  const base = materialize(c, new Map());
  change(base);
  const bases = new Map(base.drawing.map((s) => [s.key, s.props]));
  for (const frame of c.frames) {
    if (!frame.overrides.length) continue;
    const visual = materialize(c, new Map(frame.overrides.map((o) => [o.shape, o.props])));
    change(visual);
    frame.overrides = visual.drawing.flatMap((s) => {
      const props = differences(s.props, bases.get(s.key)!);
      return Object.keys(props).length ? [{ shape: s.key, props }] : [];
    });
  }
  c.drawing = base.drawing;
}

// Редактируем видимые значения. Структура рисунка и источники остаются общими для всех кадров.
export function editFrameDrawing(
  c: Component,
  frameKey: string | undefined,
  edit: (visual: Component) => Component,
): Component {
  const frame = c.frames.find((f) => f.key === frameKey);
  const byShape = new Map(frame?.overrides.map((o) => [o.shape, o.props]));
  const visual = materialize(c, byShape);
  const result = edit(visual);
  const next = { ...c, properties: result.properties };
  if (!frame) {
    next.drawing = result.drawing;
    if (c.frames.length) {
      const bases = new Map(next.drawing.map((s) => [s.key, s.props]));
      next.frames = c.frames.map((f) => ({
        ...f,
        overrides: f.overrides.flatMap((o) => {
          const base = bases.get(o.shape);
          if (!base) return [o];
          const props = differences(o.props, base);
          return Object.keys(props).length ? [{ shape: o.shape, props }] : [];
        }),
      }));
    }
    return next;
  }
  const overrides = new Map(byShape);
  next.drawing = c.drawing.map((s, i) => {
    const edited = result.drawing[i];
    if (edited.key !== s.key) throw Error('Структура рисунка изменилась.');
    const props = { ...s.props };
    const diff: ShapeProps = { ...byShape.get(s.key) };
    const fields = new Set([
      ...Object.keys(edited.props),
      ...Object.keys(s.props),
      ...Object.keys(diff),
    ] as (keyof ShapeProps)[]);
    for (const field of fields) {
      const value = edited.props[field];
      if (['source', 'cells', 'trend', 'zIndex'].includes(field)) {
        if (value === undefined) delete props[field];
        else Object.assign(props, { [field]: value });
      } else if (value === undefined || isEqual(value, s.props[field])) delete diff[field];
      else Object.assign(diff, { [field]: value });
    }
    if (Object.keys(diff).length) overrides.set(s.key, diff);
    else overrides.delete(s.key);
    return isEqual(props, s.props) ? s : { ...s, props };
  });
  next.frames = c.frames.map((f) =>
    f === frame
      ? { ...f, overrides: Array.from(overrides, ([shape, props]) => ({ shape, props })) }
      : f,
  );
  return next;
}
