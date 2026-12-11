import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CheckboxShapeElement } from '@/core/canvas/shapes/CheckboxShapeElement';
import { ProgressBarShapeElement } from '@/core/canvas/shapes/ProgressBarShapeElement';
import { RectShapeElement } from '@/core/canvas/shapes/RectShapeElement';
import { ToggleShapeElement } from '@/core/canvas/shapes/ToggleShapeElement';
import type { ThemeColors } from '@/core/canvas/types';
import { renderRustScene } from '@/core/scene/serialization/renderRustScene';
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
