import type { Shape } from '@/shared/contracts/rust/Shape';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';
import type { Place } from '@/shared/contracts/rust/Place';
import { snap, type ElementType, RUST_MAX_COORDINATE } from '@/core/scene';
import { createUuid } from '@/shared/lib/createUuid';
import type { PaletteItemType } from '../types/palette.types';
import { paletteItems } from './palette';

export const rustPalette: PaletteItemType[] = [
  { id: 100009, name: 'Прямоугольник', type: 'rectangle', category: 'Базовые', defaultProps: {} },
  ...paletteItems,
];

// В Rust нет name и label внутри props, ячейки таблицы передаются массивом.
const defaults: Partial<Record<ElementType, ShapeProps>> = {
  rectangle: { w: 120, h: 80, color: '#60a5fa' },
  circle: { w: 80, h: 80, radius: 40, color: '#60a5fa' },
  polygon: { w: 80, h: 80, sides: 3, points: [40, 0, 80, 80, 0, 80], color: '#60a5fa' },
  line: { w: 80, h: 1, strokeWidth: 3, strokeColor: '#2563eb' },
  text: { w: 120, h: 40, text: 'Текст', fontSize: 20, color: '#2563eb', textColor: '#2563eb' },
  checkbox: { text: 'Флажок' },
  table: { cells: [] },
};
export type RustImage = { src: string; w: number; h: number };
export function makeRustShape(
  type: ElementType,
  place: Place,
  worldX: number,
  worldY: number,
  image?: RustImage,
): Shape {
  const item = rustPalette.find((p) => p.type === type);
  if (!item || type === 'group' || type === 'custom' || (type === 'image' && !image))
    throw new Error('Выберите фигуру из палитры Rust.');
  const props: ShapeProps = { ...item.defaultProps, ...defaults[type], ...image };
  if ('name' in props) delete props.name;
  if ('label' in props) delete props.label;
  // Поворот корня Konva задан вокруг начала компонента.
  const angle = ((place.rotation ?? 0) * Math.PI) / 180;
  const dx = worldX - place.x,
    dy = worldY - place.y;
  const x = snap(dx * Math.cos(angle) + dy * Math.sin(angle));
  const y = snap(dy * Math.cos(angle) - dx * Math.sin(angle));
  if (![x, y].every((v) => Number.isFinite(v) && Math.abs(v) <= RUST_MAX_COORDINATE))
    throw new Error('Точка за пределами допустимых координат.');
  return {
    key: createUuid(),
    kind: type === 'progress_bar' ? 'progressBar' : type,
    name: item.name,
    props: { ...props, x, y },
  };
}
