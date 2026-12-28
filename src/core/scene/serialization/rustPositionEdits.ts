import { patchMonitorMenu } from './rustMenuEdits';
import { checkFrameEdits } from './rustFrameEdits';
import { scriptsChanged, patchScripts } from './rustScriptEdits';
import { loadedTemplates } from './rustTree';
import { renderLoadedRustScene } from './renderRustScene';
import isEqual from 'lodash/isEqual';
import type { Component } from '@/shared/contracts/rust/Component';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { Shape } from '@/shared/contracts/rust/Shape';
import type { DiagramElement } from '../types/editorElement.type';
import { replaceRustDrawing } from './rustInsertions';
import { SHAPES_MAX } from '@/shared/contracts/rust/constants';

export const RUST_MAX_COORDINATE = 10_000_000;
type View = SceneDocument['canvas']['monitorView'];
type SceneEdit = DrawingEdit | { view: true; before: View; after: View };
type DrawingEdit = { before: Component; after: Component; tree?: boolean };

function unsupported(): never {
  throw new Error('Изменилась неподдерживаемая часть схемы. Локальные правки остались на холсте.');
}

// Старые правки X/Y приходят непосредственно на элементе. Восстанавливаем абсолютное
// смещение в рисунке, сохраняя исходное расположение полей начального кадра.
function positionChange(component: Component, original: DiagramElement, el: DiagramElement) {
  const ref = original.rustShape;
  if (!ref || !isEqual({ ...el, x: original.x, y: original.y }, original)) return unsupported();
  const shape = component.drawing.find((s) => s.key === ref.shape);
  if (!shape) return unsupported();
  const frame = component.frames.find((f) => f.key === component.initialFrame);
  const override = frame?.overrides.find((o) => o.shape === shape.key);
  for (const axis of ['x', 'y'] as const) {
    if (original[axis] === el[axis]) continue;
    const props = override?.props[axis] === undefined ? shape.props : override.props;
    const value = (props[axis] ?? 0) + el[axis] - original[axis];
    if (!Number.isFinite(value) || Math.abs(value) > RUST_MAX_COORDINATE)
      throw new Error('Координата фигуры выходит за допустимые пределы');
    props[axis] = value;
  }
}

export function collectRustPositionEdits(
  source: SceneDocument,
  baseline: DiagramElement[],
  elements: DiagramElement[],
): SceneEdit[] {
  const changes: SceneEdit[] = [];
  const currentRoot = elements.find((e) => e.rustDrawing)?.rustDrawing;
  if (!currentRoot || currentRoot.key !== source.root.key || elements[0]?.key !== baseline[0]?.key)
    return unsupported();
  if (!isEqual(source.root.children, currentRoot.children)) {
    // Восстанавливаем базу для проверки плоских фигур после вставки или удаления поддерева.
    const root = { ...source.root, children: currentRoot.children };
    baseline = renderLoadedRustScene(
      { ...source, root },
      Number(baseline[0].parentKey),
      loadedTemplates(elements),
    );
    changes.push({ before: source.root, after: root, tree: true });
  }
  let offset = 0;
  for (let i = 0; i < baseline.length; i++) {
    const parent = baseline[i],
      current = elements[i + offset];
    if (!current || parent.key !== current.key) return unsupported();
    if (i === 0 && !isEqual(parent, current)) {
      const { monitorView: before, ...sheet } = parent as DiagramElement & { monitorView?: View };
      const { monitorView: after, ...edited } = current as DiagramElement & { monitorView?: View };
      if (!isEqual(sheet, edited) || !isEqual(before, source.canvas.monitorView))
        return unsupported();
      if (
        after !== undefined &&
        (!after ||
          ![after.x, after.y, after.w, after.h].every(Number.isFinite) ||
          after.w <= 0 ||
          after.h <= 0)
      )
        return unsupported();
      changes.push({ view: true, before, after });
      continue;
    }
    const before = parent.rustDrawing;
    if (!before) {
      if (!isEqual(parent, current)) return unsupported();
      continue;
    }
    const drawing = current.rustDrawing;
    if (!drawing || drawing.key !== before.key) return unsupported();
    const expected =
      drawing === before
        ? baseline.slice(i, i + 1 + before.drawing.length)
        : replaceRustDrawing([parent], parent.key, drawing);
    if (!isEqual(expected[0], current)) return unsupported();
    let after = drawing;
    for (let j = 1; j < expected.length; j++) {
      const actual = elements[i + offset + j];
      if (!actual || actual.key !== expected[j].key) return unsupported();
      if (isEqual(expected[j], actual)) continue;
      if (after === drawing) after = structuredClone(drawing);
      positionChange(after, expected[j], actual);
    }
    if (
      !isEqual(before.drawing, after.drawing) ||
      before.initialFrame !== after.initialFrame ||
      !isEqual(before.frames, after.frames) ||
      !isEqual(before.monitorMenu, after.monitorMenu) ||
      scriptsChanged(before, after) ||
      !isEqual(before.internalTags, after.internalTags) ||
      !isEqual(before.properties, after.properties) ||
      !isEqual(before.gestures, after.gestures)
    )
      changes.push({ before, after });
    offset += drawing.drawing.length - before.drawing.length;
    i += before.drawing.length;
  }
  if (
    elements.length !== baseline.length + offset ||
    baseline.find((e) => e.rustDrawing)?.rustDrawing?.key !== source.root.key
  )
    return unsupported();
  return changes;
}

function mismatch(): never {
  throw new Error('Изменилась структура фигуры или её кадра. Локальные правки остались на холсте.');
}

// В свежей версии заменяем только изменённые поля, добавляем новые ключи и
// удаляем только известные фигуры. Чужие вставки и стили не теряются.
function patchShape(before: Shape, after: Shape, current: Shape) {
  if (before.kind !== current.kind || before.parent !== current.parent) return mismatch();
  if (before.parent !== after.parent) {
    if (after.parent === undefined) delete current.parent;
    else current.parent = after.parent;
  }
  for (const key of new Set([...Object.keys(before.props), ...Object.keys(after.props)])) {
    const field = key as keyof Shape['props'];
    if (isEqual(before.props[field], after.props[field])) continue;
    if (
      (field === 'source' || field === 'text') &&
      !isEqual(current.props[field], before.props[field]) &&
      !isEqual(current.props[field], after.props[field])
    )
      return mismatch();
    if (after.props[field] === undefined) delete current.props[field];
    else Object.assign(current.props, { [field]: after.props[field] });
  }
}
// Привязка и изменение жеста должны остаться согласованными с адресами и действиями.
function patchBehavior(target: Component, before: Component, after: Component) {
  const byKey = new Map(before.drawing.map((s) => [s.key, s.props]));
  const bindingChanged =
    !isEqual(before.internalTags, after.internalTags) ||
    !isEqual(before.properties, after.properties) ||
    after.drawing.some((shape) => {
      const previous = byKey.get(shape.key);
      return (
        (shape.props.source && previous?.source !== shape.props.source) ||
        (shape.props.text?.includes('{') && previous?.text !== shape.props.text)
      );
    }) ||
    !isEqual(before.frames, after.frames);
  if (
    bindingChanged &&
    (!isEqual(target.properties, before.properties) ||
      !isEqual(target.internalTags, before.internalTags) ||
      !isEqual(target.device, before.device))
  )
    throw new Error('В компоненте изменились теги. Проверьте привязки перед сохранением.');
  // Смена имени, типа или удаление могут нарушить новые ссылки в параллельной правке.
  for (const field of ['properties', 'internalTags'] as const) {
    if (isEqual(before[field], after[field])) continue;
    if (
      !isEqual(target, before) &&
      before[field].some(
        (old) =>
          !after[field].some(
            (t) => t.key === old.key && t.name === old.name && t.valueType === old.valueType,
          ),
      )
    )
      return mismatch();
  }
  if (!isEqual(before.properties, after.properties))
    target.properties = structuredClone(after.properties);
  if (!isEqual(before.internalTags, after.internalTags))
    target.internalTags = structuredClone(after.internalTags);
  for (const on of ['click', 'doubleClick'] as const) {
    const previous = before.gestures.find((g) => g.on === on),
      edited = after.gestures.find((g) => g.on === on);
    if (isEqual(previous, edited)) continue;
    if (
      !isEqual(
        previous,
        target.gestures.find((g) => g.on === on),
      ) ||
      !isEqual(target.actions, before.actions)
    )
      throw new Error('В компоненте изменились события или действия. Проверьте настройки.');
    if (!edited) target.gestures = target.gestures.filter((g) => g.on !== on);
    else if (previous)
      target.gestures = target.gestures.map((g) => (g.on === on ? structuredClone(edited) : g));
    else target.gestures.push(structuredClone(edited));
  }
}
function patchComponent(target: Component, { before, after }: DrawingEdit) {
  checkFrameEdits(target, before, after);
  const scripts = patchScripts(target, before, after);
  patchBehavior(target, before, after);
  if (!isEqual(before.monitorMenu, after.monitorMenu)) patchMonitorMenu(target, before, after);
  Object.assign(target, scripts);
  if (after.initialFrame) target.initialFrame = after.initialFrame;
  else delete target.initialFrame;
  // Без параллельной записи сохраняем также порядок после отмены удаления.
  if (isEqual(target.drawing, before.drawing) && isEqual(target.frames, before.frames)) {
    target.drawing = structuredClone(after.drawing);
    target.frames = structuredClone(after.frames);
    return;
  }
  const old = new Map(before.drawing.map((s) => [s.key, s]));
  const next = new Map(after.drawing.map((s) => [s.key, s]));
  const live = new Map(target.drawing.map((s) => [s.key, s]));
  const removed = new Set([...old.keys()].filter((k) => !next.has(k)));
  for (const key of removed) {
    if (!isEqual(old.get(key), live.get(key))) return mismatch();
  }
  target.drawing = target.drawing.filter((s) => !removed.has(s.key));
  for (const shape of after.drawing) {
    const original = old.get(shape.key);
    const current = live.get(shape.key);
    if (!original) {
      if (current) throw new Error('В новой версии уже есть фигура с таким ключом.');
      target.drawing.push(structuredClone(shape));
    } else if (!isEqual(original, shape)) {
      if (!current) throw new Error('В текущей версии схемы больше нет изменённой фигуры');
      patchShape(original, shape, current);
    }
  }
  const groups = new Set(target.drawing.filter((s) => s.kind === 'group').map((s) => s.key));
  if (
    target.drawing.length > SHAPES_MAX ||
    target.drawing.some((s) => s.parent && !groups.has(s.parent))
  )
    return mismatch();
  for (const frame of target.frames) {
    const a = before.frames.find((f) => f.key === frame.key),
      b = after.frames.find((f) => f.key === frame.key);
    if (!a || !b) {
      if (frame.overrides.some((o) => removed.has(o.shape))) return mismatch();
      continue;
    }
    const previous = new Map(a.overrides.map((o) => [o.shape, o]));
    const editedByKey = new Map(b.overrides.map((o) => [o.shape, o]));
    const actual = new Map(frame.overrides.map((o) => [o.shape, o]));
    const changed = new Set([...previous.keys(), ...editedByKey.keys()]);
    for (const key of changed) {
      const original = previous.get(key),
        edited = editedByKey.get(key);
      const current = actual.get(key);
      if (isEqual(original, edited)) continue;
      if (!isEqual(original, current)) return mismatch();
      if (!edited) actual.delete(key);
      else if (current) current.props = structuredClone(edited.props);
      else actual.set(key, structuredClone(edited));
    }
    frame.overrides = [...actual.values()];
    if (frame.overrides.some((o) => removed.has(o.shape))) return mismatch();
  }
  if (
    before.frames.some(
      (f, i) => !isEqual(f, after.frames[i]) && !target.frames.some((t) => t.key === f.key),
    )
  )
    return mismatch();
}

export function applyRustPositionEdits(document: SceneDocument, edits: SceneEdit[]): SceneDocument {
  const updated = structuredClone(document);
  const components = new Map<string, Component>();
  function visit(component: Component) {
    components.set(component.key, component);
    for (const child of component.children) if ('component' in child) visit(child.component);
  }
  const tree = edits.find((edit): edit is DrawingEdit => !('view' in edit) && !!edit.tree);
  if (tree) {
    if (!isEqual(updated.root.children, tree.before.children))
      throw new Error(
        'Вложенные компоненты изменились на сервере. Локальные правки остались на холсте.',
      );
    updated.root.children = structuredClone(tree.after.children);
  }
  visit(updated.root);
  for (const edit of edits) {
    if ('view' in edit) {
      const remote = updated.canvas.monitorView;
      if (!isEqual(remote, edit.before) && !isEqual(remote, edit.after))
        throw new Error('Вид монитора изменился на сервере. Локальные правки остались на холсте.');
      if (edit.after) updated.canvas.monitorView = { ...edit.after };
      else delete updated.canvas.monitorView;
      continue;
    }
    if (edit.tree) continue;
    const component = components.get(edit.before.key);
    if (!component) return mismatch();
    patchComponent(component, edit);
  }
  return updated;
}
