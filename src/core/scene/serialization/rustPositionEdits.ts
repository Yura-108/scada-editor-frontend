import { collectInsertions, appendInsertions } from './rustInsertions';
import isEqual from 'lodash/isEqual';
import type { Component } from '@/shared/contracts/rust/Component';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { Shape } from '@/shared/contracts/rust/Shape';
import type { DiagramElement } from '../types/editorElement.type';

export const RUST_MAX_COORDINATE = 10_000_000;
const axes = ['x', 'y'] as const;
type Axis = (typeof axes)[number];

export interface RustPositionEdit {
  component: string;
  shape: string;
  kind: Shape['kind'];
  parent: Shape['parent'];
  frame?: string;
  axis: Axis;
  value: number;
}

function componentsOf(root: Component): Map<string, Component> {
  const result = new Map<string, Component>();
  function visit(component: Component) {
    result.set(component.key, component);
    for (const child of component.children) {
      if ('component' in child) visit(child.component);
    }
  }
  visit(root);
  return result;
}

function drawingOf(components: Map<string, Component>, componentKey: string, shapeKey: string) {
  const component = components.get(componentKey);
  const shape = component?.drawing.find(({ key }) => key === shapeKey);
  if (!component || !shape || shape.kind === 'group') {
    throw new Error('В текущей версии схемы больше нет изменённой фигуры');
  }
  const frame = component.frames.find(({ key }) => key === component.initialFrame);
  const override = frame?.overrides.find(({ shape }) => shape === shapeKey);
  return { shape, frame, override };
}

type DrawingEdit = RustPositionEdit | { insertion: Shape; component: string };
/** Кроме координат поддерживаем только добавление из палитры в конец рисунка корня. */
export function collectRustPositionEdits(
  source: SceneDocument,
  baseline: DiagramElement[],
  elements: DiagramElement[],
): DrawingEdit[] {
  const components = componentsOf(source.root);
  const unsupported = () =>
    new Error(
      'Поддерживаются только вставка фигур и изменение координат. Локальные правки остались на холсте.',
    );
  const { existing, additions } = collectInsertions(source, baseline, elements, unsupported);
  const edits: DrawingEdit[] = additions.map((insertion) => ({
    insertion,
    component: source.root.key,
  }));
  for (const [index, element] of existing.entries()) {
    const original = baseline[index];
    if (element === original) continue;
    const ref = original.rustShape;
    const comparable = ref ? { ...element, x: original.x, y: original.y } : element;
    if (element.key !== original.key || !isEqual(comparable, original)) throw unsupported();
    if (!ref) continue;
    if (element.x === original.x && element.y === original.y) continue;
    const { shape, frame, override } = drawingOf(components, ref.component, ref.shape);
    for (const axis of axes) {
      if (element[axis] === original[axis]) continue;
      const delta = element[axis] - original[axis];
      const frameValue = override?.props[axis];
      const value = (frameValue ?? shape.props[axis] ?? 0) + delta;
      if (!Number.isFinite(value) || Math.abs(value) > RUST_MAX_COORDINATE) {
        throw new Error('Координата фигуры выходит за допустимые пределы');
      }
      edits.push({
        ...ref,
        kind: shape.kind,
        parent: shape.parent,
        axis,
        value,
        ...(frameValue !== undefined && { frame: frame?.key }),
      });
    }
  }
  return edits;
}

/** При подтверждённом конфликте меняем только выбранные локальные поля в свежей версии. */
export function applyRustPositionEdits(
  document: SceneDocument,
  edits: DrawingEdit[],
): SceneDocument {
  const updated = structuredClone(document);
  const components = componentsOf(updated.root);
  const additions: Shape[] = [];
  for (const edit of edits) {
    if ('insertion' in edit) {
      if (edit.component !== updated.root.key)
        throw new Error('Корень схемы изменился. Вставка отменена.');
      additions.push(edit.insertion);
      continue;
    }
    const { shape, frame, override } = drawingOf(components, edit.component, edit.shape);
    if (
      shape.kind !== edit.kind ||
      shape.parent !== edit.parent ||
      (edit.frame !== undefined && (frame?.key !== edit.frame || !override)) ||
      (edit.frame === undefined && override?.props[edit.axis] !== undefined)
    ) {
      throw new Error(
        'Изменилась структура фигуры или её кадра. Перенесите координаты в свежую версию вручную.',
      );
    }
    const props = edit.frame === undefined ? shape.props : override!.props;
    props[edit.axis] = edit.value;
  }
  appendInsertions(updated.root, additions);
  return updated;
}
