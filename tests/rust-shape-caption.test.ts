import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CheckboxShapeElement } from '@/core/canvas/shapes/CheckboxShapeElement';
import { ProgressBarShapeElement } from '@/core/canvas/shapes/ProgressBarShapeElement';
import { RectShapeElement } from '@/core/canvas/shapes/RectShapeElement';
import { ToggleShapeElement } from '@/core/canvas/shapes/ToggleShapeElement';
import type { ThemeColors } from '@/core/canvas/types';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';
import { renderMonitorDrawing, renderRustScene } from '@/core/scene/serialization/renderRustScene';
import type { LeafElement } from '@/core/scene/types/editorElement.type';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { Shape } from '@/shared/contracts/rust/Shape';

vi.mock('react-konva', () => ({
  Group: ({ children }: { children?: ReactNode }) => children,
  Circle: () => null,
  Line: () => null,
  Rect: () => null,
  Text: ({ text }: { text: string }) => text,
}));

// Проверяем текст, переданный фигурами на холст, без измерения через браузерный Konva.Text.
vi.mock('@/core/canvas/shapes/ShapeInscription', () => ({
  ShapeInscription: ({ text }: { text: string }) => text,
}));

function renderShape(kind: 'rectangle' | 'checkbox' | 'toggle' | 'progressBar', el: LeafElement) {
  const props = {
    el,
    isSelected: false,
    stateId: undefined,
    runtime: undefined,
    snap: (value: number) => value,
    onElementClick: vi.fn(),
    updateElementVisual: vi.fn(),
  };
  if (kind === 'rectangle') {
    const themeColors = { strokeDefault: 'black', labelDefault: 'black' } as ThemeColors;
    return renderToStaticMarkup(
      createElement(RectShapeElement, { ...props, rendered: el, themeColors }),
    );
  }
  const renderer = {
    checkbox: CheckboxShapeElement,
    toggle: ToggleShapeElement,
    progressBar: ProgressBarShapeElement,
  }[kind];
  return renderToStaticMarkup(createElement(renderer, props));
}

async function loadShape(kind: Shape['kind'], text?: string) {
  const document: SceneDocument = {
    v: 1,
    name: 'Сцена',
    params: [],
    canvas: { w: 240, h: 120 },
    root: {
      key: 'root',
      name: 'Корень',
      place: { x: 0, y: 0, w: 240, h: 120 },
      properties: [],
      internalTags: [],
      links: [],
      actions: [],
      reactions: [],
      bindings: [],
      gestures: [],
      drawing: [
        {
          key: 'shape',
          kind,
          name: 'Имя в слоях',
          props: { w: 100, h: 40, text, showPercentage: false },
        },
      ],
      frames: [],
      children: [],
    },
  };
  const elements = await renderRustScene(document, 1, vi.fn());
  return elements.find(({ key }) => key.endsWith('/drawing/shape')) as LeafElement;
}

describe('Надписи фигур на холсте', () => {
  it.each(['rectangle', 'checkbox', 'toggle', 'progressBar'] as const)(
    'для %s сохраняет имя в слоях и рисует только явную надпись Rust',
    async (kind) => {
      const unnamedOnCanvas = await loadShape(kind);
      expect(unnamedOnCanvas.label).toBe('Имя в слоях');
      expect(renderShape(kind, unnamedOnCanvas)).toBe('');

      const captioned = await loadShape(kind, 'Надпись на холсте');
      expect(renderShape(kind, captioned)).toBe('Надпись на холсте');

      const legacy = { ...unnamedOnCanvas, explicitShapeText: undefined };
      expect(renderShape(kind, legacy)).toBe('Имя в слоях');
    },
  );
});

describe('Шкала progressBar', () => {
  it('показывает массу из тега Rust в процентах от вместимости', () => {
    const node: MonitorComponent = {
      id: '1/tank',
      key: 'tank',
      name: 'Танк',
      place: { x: 0, y: 0, w: 200, h: 40 },
      properties: [{ key: 'a', name: 'Mass', path: 'tank.mass', valueType: 'int' }],
      internalTags: [],
      actions: [],
      bindings: [],
      reads: [],
      gestures: [],
      children: [],
      frames: [],
      drawing: [
        {
          key: 'level',
          kind: 'progressBar',
          props: { w: 200, h: 40, source: 'Mass', min: 0, max: 153000, showPercentage: true },
        },
      ],
    };
    const [bar] = renderMonitorDrawing(
      node,
      new Map([['tank.mass', { path: 'tank.mass', value: 76500, quality: 'good' }]]),
    );
    expect((bar as LeafElement).value).toBe(76500);
    expect(renderShape('progressBar', bar as LeafElement)).toBe('50%');
  });

  it.each([
    [25, undefined, undefined, '25%'],
    [0, -50, 50, '50%'],
    ['12,5', 10, 20, '25%'],
    [5, 10, 20, '0%'],
    [22, 10, 20, '100%'],
    [10, 10, 10, '—'],
    [10, 20, 10, '—'],
    ['', -10, 10, '—'],
    ['нет данных', 0, 100, '—'],
  ] as const)('значение %s при границах %s и %s', async (value, min, max, expected) => {
    const bar = await loadShape('progressBar');
    expect(renderShape('progressBar', { ...bar, value, min, max, showPercentage: true })).toBe(
      expected,
    );
  });
});
