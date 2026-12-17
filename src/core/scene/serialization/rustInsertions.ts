import isEqual from 'lodash/isEqual';
import type { Shape } from '@/shared/contracts/rust/Shape';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import { SHAPES_MAX } from '@/shared/contracts/rust/constants';
import type { DiagramElement } from '../types/editorElement.type';
import { shapeElement } from './renderRustScene';

type Root = SceneDocument['root'];

function preview(root: Root, parentKey: string, shape: Shape) {
  const key = parentKey + '/drawing/' + shape.key;
  const element = shapeElement(shape, shape.props, key, parentKey, undefined, new Map());
  element.rustShape = { component: root.key, shape: shape.key };
  element.rustInsertion = shape;
  return element;
}

function checkLimit(count: number) {
  if (count > SHAPES_MAX) throw new Error('В рисунке допускается до ' + SHAPES_MAX + ' фигур.');
}

export function insertRustShape(
  root: Root,
  sceneId: number,
  elements: DiagramElement[],
  shape: Shape,
) {
  const parentKey = 'rust:' + sceneId + '/root/' + root.key;
  const parent = elements.find((el) => el.key === parentKey);
  if (parent?.type !== 'group') throw new Error('Не найден корень открытой схемы.');
  checkLimit(root.drawing.length + elements.filter((el) => el.rustInsertion).length + 1);
  const added = preview(root, parentKey, shape);
  if (elements.some((el) => el.key === added.key)) throw new Error('Ключ фигуры уже занят.');
  const next = elements.map((el) =>
    el === parent ? { ...parent, composition: [...parent.composition, added.key] } : el,
  );
  return { elements: [...next, added], selectedIds: [added.key] };
}

// До ответа шлюза новые фигуры лежат в конце elements. Проверяем и саму фигуру,
// и точный список пополнений composition, не маскируя другие изменения.
export function collectInsertions(
  source: SceneDocument,
  baseline: DiagramElement[],
  elements: DiagramElement[],
  unsupported: () => Error,
) {
  if (elements.length < baseline.length) throw unsupported();
  if (elements.length === baseline.length) return { existing: elements, additions: [] };
  const existing = elements.slice(0, baseline.length);
  const parentIndex = baseline.findIndex(
    (el) => el.key.endsWith('/root/' + source.root.key) && el.type === 'group',
  );
  const parent = baseline[parentIndex];
  if (!parent) throw unsupported();
  const extra = elements.slice(baseline.length);
  const additions = extra.map((el) => {
    const shape = el.rustInsertion;
    if (!shape || shape.parent !== undefined || shape.kind === 'group') throw unsupported();
    const { x, y } = el;
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e7 || Math.abs(y) > 1e7)
      throw new Error('Координата фигуры выходит за допустимые пределы');
    if (!isEqual(el, { ...preview(source.root, parent.key, shape), x, y })) throw unsupported();
    return { ...shape, props: { ...shape.props, x, y } };
  });
  const expected = [...parent.composition, ...extra.map((el) => el.key)];
  if (!isEqual(existing[parentIndex].composition, expected)) throw unsupported();
  existing[parentIndex] = { ...existing[parentIndex], composition: parent.composition };
  return { existing, additions };
}

export function appendInsertions(root: Root, additions: Shape[]) {
  if (!additions.length) return;
  checkLimit(root.drawing.length + additions.length);
  const keys = new Set(root.drawing.map((shape) => shape.key));
  for (const shape of additions) {
    if (keys.has(shape.key))
      throw new Error(
        'В новой версии уже есть фигура с таким ключом. Локальные правки остались на холсте.',
      );
    keys.add(shape.key);
    root.drawing.push(shape);
  }
}
