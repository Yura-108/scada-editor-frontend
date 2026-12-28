import type { Shape } from '@/shared/contracts/rust/Shape';
import type { Component } from '@/shared/contracts/rust/Component';
import { SHAPES_MAX } from '@/shared/contracts/rust/constants';
import type { DiagramElement, GroupElement } from '../types/editorElement.type';
import { addDrawing } from './renderRustScene';

// Заменяем только участок рисунка. Вложенные компоненты и экземпляры шаблонов
// уже загружены и не участвуют в повторном построении.
export function replaceRustDrawing(
  elements: DiagramElement[],
  parentKey: string,
  component: Component,
) {
  const index = elements.findIndex((el) => el.key === parentKey);
  const parent = elements[index];
  if (parent?.type !== 'group' || parent.rustDrawing?.key !== component.key)
    throw new Error('Компонент схемы изменился.');
  if (component.drawing.length > SHAPES_MAX)
    throw new Error('В рисунке допускается до ' + SHAPES_MAX + ' фигур.');
  const container: GroupElement = {
    ...parent,
    type: 'group',
    rustDrawing: component,
    monitorMenu: component.monitorMenu,
  };
  const drawing: DiagramElement[] = [];
  const defaults = new Map(
    [...component.properties, ...component.internalTags].map((p) => [p.name, p.default]),
  );
  addDrawing(component, container, drawing, true, defaults);
  return [
    ...elements.slice(0, index),
    container,
    ...drawing,
    ...elements.slice(index + 1 + parent.rustDrawing.drawing.length),
  ];
}

export function insertRustShape(
  root: Component,
  sceneId: number,
  elements: DiagramElement[],
  shape: Shape,
  containerKey?: string,
) {
  const key = containerKey ?? 'rust:' + sceneId + '/root/' + root.key;
  const current = elements.find((el) => el.key === key)?.rustDrawing;
  if (!current) throw new Error('Не найден корень открытой схемы.');
  if (current.drawing.some((s) => s.key === shape.key)) throw new Error('Ключ фигуры уже занят.');
  return {
    elements: replaceRustDrawing(elements, key, {
      ...current,
      drawing: [...current.drawing, shape],
    }),
    selectedIds: [key + '/drawing/' + shape.key],
  };
}
