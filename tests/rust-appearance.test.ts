import { it, expect } from 'vitest';
import type { Component } from '@/shared/contracts/rust/Component';
import { renderRustScene, trendPens } from '@/core/scene';
import { editFrameDrawing } from '@/modules/editor/lib/rustFrames';
import { editProperty } from '@/modules/editor/lib/rustProperties';
import { polygonPoints, validateAppearance, type Style } from '@/modules/editor/lib/rustAppearance';

const root: Component = {
  name: 'Пост',
  key: 'root',
  place: { x: 0, y: 0, w: 800, h: 600 },
  children: [],
  properties: [
    { key: 'p', name: 'ST', tag: { relative: 'ST' }, valueType: 'int', default: 7, label: 'Режим' },
  ],
  internalTags: [],
  links: [],
  bindings: [],
  actions: [],
  gestures: [],
  reactions: [],
  frames: [{ key: 'active', name: 'Включён', overrides: [] }],
  drawing: [
    {
      kind: 'polygon',
      key: 'valve',
      props: { sides: 3, w: 120, h: 60, points: [60, 0, 120, 60, 0, 60] },
    },
    {
      kind: 'table',
      key: 'table',
      props: { rows: 5, cols: 2, colWidths: [1, 3], cells: [{ row: 3, col: 1, value: 'ABC' }] },
    },
    { kind: 'trend', key: 'trend', props: {} },
    { kind: 'arc', key: 'arc', props: { innerRadius: 40, radius: 50 } },
    { kind: 'gauge', key: 'gauge', props: { min: 0, max: 100 } },
  ],
};
function apply(c: Component, key: string, style: Style, frame?: string) {
  const next = editFrameDrawing(c, frame, (v) => editProperty(v, key, { style }));
  validateAppearance(next, key);
  return next;
}
it('строит многоугольник в габаритах фигуры и не меняет базу при правке кадра', () => {
  const next = apply(root, 'valve', { sides: 6 }, 'active');
  const p = next.frames[0].overrides[0].props;
  expect(p.sides).toBe(6);
  expect(p.points).toHaveLength(12);
  expect(p.points?.slice(0, 2)).toEqual([60, 0]);
  expect(p.points?.[7]).toBe(60);
  expect(next.drawing).toEqual(root.drawing);
  expect(polygonPoints(1000, 10, 10)).toHaveLength(2000);
  for (const n of [2, 3.5, 1001]) expect(() => polygonPoints(n, 10, 10)).toThrow();
});
it('пересчитывает веса при изменении числа столбцов и защищает заполненные ячейки', () => {
  const next = apply(root, 'table', { cols: 3 });
  expect(next.drawing[1].props.colWidths).toEqual([1, 3, 2]);
  expect(() => apply(root, 'table', { rows: 3 })).toThrow(/Ячейка/);
  expect(() => apply(root, 'table', { cols: 1 }, 'active')).toThrow(/Ячейка/);
  expect(root.drawing[1].props.cells).toHaveLength(1);
});
it('показывает статические поля и значения свойств, оставляет ячейки и перья общими', async () => {
  const cells = [
    { row: 0, col: 0, source: { field: 'value', property: 'ST' } },
    { row: 1, col: 1, source: { field: 'label', property: 'ST' } },
  ] as const;
  const table = apply(root, 'table', { cells: [...cells] }, 'active');
  const c = apply(
    table,
    'trend',
    { trend: { window: 900, step: 60, pens: [{ property: 'ST', k: 2, b: 5, width: 3 }] } },
    'active',
  );
  expect(c.frames[0].overrides).toEqual([]);
  const items = await renderRustScene(
    { v: 1, name: 'Тест', params: [], canvas: { w: 800, h: 600 }, root: c },
    1,
    () => {
      throw Error();
    },
  );
  expect(items.find((e) => e.type === 'table')).toMatchObject({
    cells: { '0_0': { value: '7' }, '1_1': { value: 'Режим' } },
  });
  const el = items.find((e) => e.type === 'trend')!;
  expect(el).toMatchObject({ trend: { window: 900, step: 60 } });
  expect(trendPens(el)[0]).toMatchObject({ name: 'ST', k: 2, b: 5, width: 3 });
});
it('проверяет шкалу и повторные перья', () => {
  expect(() => apply(root, 'gauge', { min: 100 })).toThrow(/Максимум/);
  expect(() => apply(root, 'trend', { trend: { min: 10, max: 1 } })).toThrow(/шкалы/);
  expect(() =>
    apply(root, 'trend', { trend: { pens: [{ property: 'ST' }, { property: 'ST' }] } }),
  ).toThrow(/перьев/);
});
it('синхронизирует радиус и размер дуги', () => {
  const arc = apply(root, 'arc', { radius: 25, angle: 180, rotate: 30 });
  expect(arc.drawing[3].props).toMatchObject({
    radius: 25,
    innerRadius: 25,
    w: 50,
    h: 50,
    angle: 180,
    rotate: 30,
  });
});
