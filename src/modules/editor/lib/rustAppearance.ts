import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';
import type { Shape } from '@/shared/contracts/rust/Shape';
import type { Component } from '@/shared/contracts/rust/Component';
import { TABLE_SIDE_MAX, PENS_MAX } from '@/shared/contracts/rust/constants';

export type Style = Omit<ShapeProps, 'source' | 'zIndex' | 'x' | 'y' | 'rotation'>;
export function polygonPoints(n: number, w: number, h: number) {
  if (!Number.isInteger(n) || n < 3 || n > 1000)
    throw Error('Количество углов должно быть от 3 до 1000.');
  const points: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n;
    points.push((w * (1 + Math.sin(a))) / 2, (h * (1 - Math.cos(a))) / 2);
  }
  return points;
}
// Как в PolygonShapeElement, вершины могут отсутствовать в импортированной схеме.
export function rustPolygonPoints(p: Pick<ShapeProps, 'points' | 'sides' | 'radius' | 'w' | 'h'>) {
  const count = Math.max(3, Math.min(1000, Math.round(p.sides || 3)));
  if (p.points?.length === count * 2) return p.points;
  const d = 2 * (p.radius || 40);
  return polygonPoints(count, d, d).map((v, i) => v + (((i % 2 ? p.h : p.w) ?? 0) - d) / 2);
}

export function resizeTracks(values: number[] | undefined, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > TABLE_SIDE_MAX)
    throw Error('Проверьте размер таблицы.');
  const average = values?.length ? values.reduce((sum, n) => sum + n, 0) / values.length : 1;
  return Array.from({ length: count }, (_, i) => values?.[i] ?? average);
}
export function stylePatch(shape: Shape, current: ShapeProps, style: Style): Style {
  const patch = { ...style };
  const p = { ...current, ...patch };
  if (shape.kind === 'polygon' && patch.sides !== undefined)
    patch.points = polygonPoints(patch.sides, p.w || 80, p.h || 80);
  if (patch.radius !== undefined && ['circle', 'arc'].includes(shape.kind)) {
    patch.w = patch.h = 2 * patch.radius;
    if ((p.innerRadius ?? 0) > patch.radius) patch.innerRadius = patch.radius;
  }
  if (shape.kind === 'table') {
    if (patch.rows !== undefined && p.rowHeights)
      patch.rowHeights = resizeTracks(p.rowHeights, patch.rows);
    if (patch.cols !== undefined && p.colWidths)
      patch.colWidths = resizeTracks(p.colWidths, patch.cols);
  }
  return patch;
}

export function validateAppearance(c: Component, key: string) {
  const shape = c.drawing.find((s) => s.key === key);
  if (!shape) return;
  const p = shape.props;
  if (shape.kind === 'trend' && p.trend) {
    const { pens = [], min, max } = p.trend;
    if (min !== undefined && max !== undefined && min >= max)
      throw Error('Верхняя граница шкалы должна быть больше нижней.');
    if (pens.length > PENS_MAX || new Set(pens.map((t) => t.property)).size !== pens.length)
      throw Error('Проверьте число перьев и повторяющиеся теги.');
    if (pens.some((t) => t.k === 0)) throw Error('Коэффициент пера не может быть нулём.');
  }
  if (!['table', 'gauge', 'slider', 'progressBar'].includes(shape.kind)) return;
  const check = (v: ShapeProps) => {
    if (shape.kind !== 'table') {
      if ((v.min ?? 0) >= (v.max ?? 100)) throw Error('Максимум должен быть больше минимума.');
      return;
    }
    const rows = v.rows ?? 4,
      cols = v.cols ?? 3;
    if ([rows, cols].some((n) => !Number.isInteger(n) || n < 1 || n > TABLE_SIDE_MAX))
      throw Error('Проверьте размер таблицы.');
    if (
      (v.rowHeights && v.rowHeights.length !== rows) ||
      (v.colWidths && v.colWidths.length !== cols)
    )
      throw Error('Проверьте размеры строк и столбцов в других кадрах.');
    if (p.cells?.some((cell) => cell.row >= rows || cell.col >= cols))
      throw Error(
        'Ячейка за пределами таблицы. Проверьте размеры во всех кадрах или очистите ячейку.',
      );
  };
  check(p);
  for (const f of c.frames) {
    const o = f.overrides.find((o) => o.shape === key);
    if (o) check({ ...p, ...o.props });
  }
}
