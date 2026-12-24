import { it, expect } from 'vitest';
import { monitorTransform } from '@/modules/monitor/model/rustMonitorView';
const size = { width: 800, height: 400 };
const canvas = { w: 1200, h: 900, monitorView: { x: -10.5, y: 30, w: 400, h: 100 } };
it('вписывает заданную ширину и начинает с верхнего края, независимо от высоты рамки', () => {
  expect(monitorTransform(canvas, size)).toEqual({ x: 21, y: -60, scale: 2, top: 30 });
  expect(monitorTransform(canvas, { width: 400, height: 500 })).toEqual({
    x: 10.5,
    y: -30,
    scale: 1,
    top: 30,
  });
});
it('ограничивает вертикальную прокрутку листом и допускает выход исходной области за лист', () => {
  expect(monitorTransform(canvas, size, 999)).toEqual({ x: 21, y: -1400, scale: 2, top: 700 });
  expect(monitorTransform(canvas, size, -100).top).toBe(0);
  const above = { ...canvas, monitorView: { ...canvas.monitorView, y: -40 } };
  expect(monitorTransform(above, size, -100).top).toBe(-40);
});
it('вписывает весь лист старого выпуска по центру', () => {
  expect(monitorTransform({ w: 800, h: 800 }, size)).toEqual({
    scale: 0.5,
    x: 200,
    y: 0,
    top: undefined,
  });
});
