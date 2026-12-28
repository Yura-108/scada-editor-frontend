import { expect, it } from 'vitest';
import { bindActiveStateReader, measureText, renderLoadedRustScene } from '@/core/scene';
import type { Component } from '@/shared/contracts/rust/Component';
import type { Shape } from '@/shared/contracts/rust/Shape';
import { canvasLayout, dragChange, hitBox } from '@/modules/editor/lib/rustCanvasLayout';
import { geometry, transformDrawing } from '@/modules/editor/lib/rustGeometry';
import { flipDrawing } from '@/modules/editor/lib/rustFlip';

bindActiveStateReader(() => ({}));

it('использует точки по умолчанию для импортированных фигур без points', () => {
  const root = component(
    { key: 'c', kind: 'curve', props: {} },
    { key: 'p', kind: 'polygon', props: { sides: 4, radius: 20, w: 100, h: 80 } },
  );
  const [curve, polygon] = layout(root);
  expect(curve).toMatchObject({ w: 160, h: 60 });
  expect(polygon).toMatchObject({ x: 30, y: 20, w: 40, h: 40 });
  transformDrawing(root, ['p'], { w: 80 });
  expect(layout(root)[1]).toMatchObject({ x: 30, y: 20, w: 80, h: 40 });
});

const line: Shape = {
  key: 'l',
  kind: 'line',
  props: { x: 0, y: 90, w: 0, h: 20, x1: 0, y1: 100, x2: 0, y2: 80 },
};
function component(...drawing: Shape[]): Component {
  return {
    key: 'r',
    name: 'Корень',
    place: { x: 0, y: 0, w: 500, h: 400 },
    children: [],
    links: [],
    properties: [],
    internalTags: [],
    reactions: [],
    gestures: [],
    bindings: [],
    actions: [],
    frames: [],
    drawing: structuredClone(drawing),
  };
}
function layout(root: Component) {
  return canvasLayout(
    renderLoadedRustScene(
      { v: 1, name: 'Схема', params: [], canvas: { w: 500, h: 400 }, root },
      1,
      new Map(),
    ),
  );
}
it('№149 — вертикальная линия не перехватывает щелчок по соседу', () => {
  const root = component(
    { key: 'a', kind: 'rectangle', props: { x: 12, y: 90, w: 20, h: 10 } },
    line,
  );
  const items = layout(root);
  expect(items[1]).toMatchObject({ x: 0, y: 80, w: 0, h: 20 });
  expect(hitBox(items, [], { x: 20, y: 95 }, 1)?.box).toBe(items[0]);
  expect(hitBox(items, [], { x: 0, y: 81 }, 2)?.box).toBe(items[1]);
  expect(hitBox(items, [], { x: 3, y: 90 }, 2)).toBeUndefined();
});
it('сохраняет середину, порядок концов и нулевую ширину при переносе и растяжении', () => {
  const root = component(line);
  transformDrawing(root, ['l'], { x: 10, y: 30 });
  const [box] = layout(root);
  expect(box).toMatchObject({ x: 10, y: 30, w: 0, h: 20 });
  transformDrawing(root, ['l'], dragChange(box, 'size', { x: 10, y: 50 }, { x: 13, y: 90 }, true));
  expect(root.drawing[0].props).toMatchObject({
    x: 10,
    y: 60,
    x1: 10,
    x2: 10,
    y1: 90,
    y2: 30,
    w: 0,
    h: 60,
  });
});
it('горизонтальная линия остаётся плоской после поворота и отражения', () => {
  const root = component({
    key: 'l',
    kind: 'line',
    props: { x: 50, y: 10, x1: 70, x2: 30, y1: 10, y2: 10, h: 0, rotation: 90 },
  });
  expect(layout(root)[0]).toMatchObject({ x: 50, y: -10, w: 40, h: 0 });
  transformDrawing(root, ['l'], { w: 80 });
  expect(layout(root)[0]).toMatchObject({ x: 50, y: -10, w: 80, h: 0 });
  const flipped = flipDrawing(root, undefined, ['l'], 'flipY');
  expect(layout(flipped)[0].y).toBeCloseTo(70);
  expect(layout(flipped)[0].x).toBeCloseTo(50);
});
it.each(['polygon', 'curve'] as const)('учитывает локальные точки %s со смещением', (kind) => {
  const points = kind === 'polygon' ? [-5, 4, 15, 4, 10, 24] : [-5, 4, 15, 4, 10, 24, 0, 9];
  const root = component({ key: 'p', kind, props: { x: 25, y: 10, w: 300, h: 200, points } });
  expect(layout(root)[0]).toMatchObject({ x: 20, y: 14, w: 20, h: 20 });
  transformDrawing(root, ['p'], { x: 30, w: 40, h: 60 });
  expect(layout(root)[0]).toMatchObject({ x: 30, y: 14, w: 40, h: 60 });
});
it('измеряет текст текущего кадра, включая фиксированную ширину', () => {
  const root = component({
    key: 't',
    kind: 'text',
    props: { x: 10, y: 20, text: 'A', w: 300, h: 200 },
  });
  root.frames = [
    { key: 'f', name: 'Кадр', overrides: [{ shape: 't', props: { text: 'Кран', fontSize: 20 } }] },
  ];
  root.initialFrame = 'f';
  const size = measureText({ text: 'Кран', fontSize: 20 });
  expect(layout(root)[0]).toMatchObject(size);
  expect(geometry(root.drawing[0], root.frames[0].overrides[0].props)).toMatchObject(size);
  root.drawing[0].props.autoWidth = false;
  expect(layout(root)[0].w).toBe(300);
});
