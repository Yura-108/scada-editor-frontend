import { createElement, type DragEvent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Konva from 'konva';
import { usePendingPlacement } from '@/modules/editor/ui/canvas/hooks/usePendingPlacement';

const { getState } = vi.hoisted(() => ({ getState: vi.fn() }));
vi.mock('@/modules/editor/model/editorStore', () => ({ useEditorStore: { getState } }));

const stage = {
  setPointersPositions: vi.fn(),
  getPointerPosition: () => ({ x: 80, y: 120 }),
  scaleX: () => 2,
  x: () => 20,
  y: () => 40,
};

function setup(backend: 'java' | 'rust', versionPreview: object | null = null) {
  const pendingPlacement = { id: 1, type: 'rectangle' } as const;
  const state = {
    pendingPlacement,
    scene: { backend },
    versionPreview,
    elements: [],
    addElementAt: vi.fn(),
    setPendingPlacement: vi.fn(),
  };
  getState.mockReturnValue(state);

  const observe = vi.fn<(handlers: ReturnType<typeof usePendingPlacement>) => void>();
  function Probe() {
    const handlers = usePendingPlacement({
      stageRef: { current: stage as unknown as Konva.Stage },
      pendingPlacement,
    });
    observe(handlers);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));

  const event = {
    preventDefault: vi.fn(),
    dataTransfer: { dropEffect: 'none' },
    nativeEvent: {},
  };
  return {
    handlers: observe.mock.calls[0][0],
    state,
    event,
    drag: event as unknown as DragEvent<HTMLElement>,
  };
}

describe('Вставка из палитры', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['черновик Rust', 'rust', null],
    ['старая версия Java', 'java', { versionNo: 2 }],
  ] as const)('блокирует вставку на холст в режиме «%s»', (_, backend, preview) => {
    const { handlers, state, event, drag } = setup(backend, preview);
    handlers.placementDropProps.onDragOver(drag);
    handlers.placementDropProps.onDrop(drag);
    handlers.handleStagePlacementClick();

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.dataTransfer.dropEffect).toBe('none');
    expect(stage.setPointersPositions).not.toHaveBeenCalled();
    expect(state.addElementAt).not.toHaveBeenCalled();
  });

  it('вставляет фигуру в черновик Java в мировых координатах', () => {
    const { handlers, state, event, drag } = setup('java');
    handlers.placementDropProps.onDragOver(drag);
    handlers.placementDropProps.onDrop(drag);

    expect(event.dataTransfer.dropEffect).toBe('copy');
    expect(stage.setPointersPositions).toHaveBeenCalledWith(event.nativeEvent);
    expect(state.addElementAt).toHaveBeenCalledExactlyOnceWith(30, 40, 'rectangle');
    expect(state.setPendingPlacement).toHaveBeenCalledWith(null);
  });
});
