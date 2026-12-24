import { afterEach, expect, it, vi } from 'vitest';
import { readRustScene } from '@/core/project';
import {
  collectRustPositionEdits,
  applyRustPositionEdits,
  insertRustShape,
  type ElementType,
} from '@/core/scene';
import { makeRustShape, rustPalette } from '@/modules/editor/lib/rustPalette';
import { runRustAction as act } from '@/modules/editor/model/rustCanvas';
import { canvasLayout, dragChange } from '@/modules/editor/lib/rustCanvasLayout';
import { placeRustNode } from '@/modules/editor/model/rustNodes';
import { placeRustShape } from '@/modules/editor/model/placeRustShape';
import { useEditorStore as store } from '@/modules/editor/model/editorStore';
import { applyLoadedScene } from '@/modules/editor/model/editorStoreInternals';
import { setRustShapePosition } from '@/modules/editor/model/saveRustDraft';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';

const place = { x: 100, y: 60, w: 800, h: 600, rotation: 90 };
const document: SceneDocument = {
  v: 1,
  name: 'Линия',
  params: [],
  canvas: { w: 800, h: 600 },
  root: {
    key: 'root',
    name: 'Корень',
    place,
    properties: [],
    internalTags: [],
    links: [],
    actions: [],
    reactions: [],
    bindings: [],
    gestures: [],
    children: [],
    drawing: [{ key: 'old', kind: 'rectangle', props: { x: 10, y: 15 } }],
    initialFrame: 'main',
    frames: [{ key: 'main', name: 'Кадр', overrides: [{ shape: 'old', props: { x: 20 } }] }],
  },
};
const open = async () => {
  const entry = await readRustScene({ document, version: { versionNo: 7 } }, 1, 2);
  store.setState({
    currentProject: {
      id: 1,
      name: 'Проект',
      access: { edit: true, operate: false, view: true, level: 1 },
    },
    sceneSource: 'draft',
  });
  applyLoadedScene(entry.scene, 7, entry.elements);
  store.temporal.getState().clear();
  return entry;
};
afterEach(() => {
  vi.unstubAllGlobals();
  store.setState(store.getInitialState());
});

const drawing = () => store.getState().elements.find((el) => el.rustDrawing)!.rustDrawing!;
it('группирует, перемещает, копирует с кадром и удаляет группу без осиротевших ссылок', async () => {
  const { scene, elements } = await open();
  await placeRustShape(scene, 'circle', 40, 100);
  const keys = store
    .getState()
    .elements.filter((el) => el.rustShape)
    .map((el) => el.key);
  expect(act('group', keys)).toBe(true);
  const group = drawing().drawing.at(-1)!;
  expect(group.kind).toBe('group');
  expect(act({ x: 100, y: 120 })).toBe(true);
  expect(drawing().frames[0].overrides[0].props.x).toBe(100);
  const moved = structuredClone(drawing().frames[0].overrides);
  expect(new Set(moved.map((o) => o.shape))).toEqual(new Set(drawing().drawing.map((s) => s.key)));
  expect(act('copy')).toBe(true);
  expect(act('paste')).toBe(true);
  const duplicate = drawing().drawing.at(-1)!;
  expect(duplicate.key).not.toBe(group.key);
  expect(drawing().drawing.filter((s) => s.parent === duplicate.key)).toHaveLength(2);
  expect(drawing().frames[0].overrides).toHaveLength(moved.length * 2);
  expect(act('delete')).toBe(true);
  expect(new Set(drawing().frames[0].overrides)).toEqual(new Set(moved));
  expect(act('undo')).toBe(true);
  expect(drawing().drawing).toHaveLength(6);
  expect(act('redo')).toBe(true);
  const changes = collectRustPositionEdits(document, elements, store.getState().elements);
  const saved = applyRustPositionEdits(document, changes);
  expect(saved.root.drawing).toEqual(drawing().drawing);
  expect(saved.root.frames).toEqual(drawing().frames);
  expect(document.root.drawing).toHaveLength(1);
});

it('меняет размер и угол, переносит правки через сохранение и отмену', async () => {
  const { elements } = await open();
  const key = elements.at(-1)!.key;
  expect(act({ w: 120, h: 60, rotation: 90 }, [key])).toBe(true);
  const send = vi.fn<typeof fetch>().mockImplementation(async (_, init) => {
    const body = JSON.parse(String(init?.body));
    return Response.json({
      document: body.document,
      version: { versionNo: body.basedOnVersion + 1, kind: 'manual' },
    });
  });
  vi.stubGlobal('fetch', send);
  expect(await store.getState().exportScene()).toBe(true);
  expect(drawing().drawing).toEqual(document.root.drawing);
  expect(drawing().frames[0].overrides[0].props).toEqual({ x: 20, w: 120, h: 60, rotation: 90 });
  expect(act('undo')).toBe(true);
  expect(await store.getState().exportScene()).toBe(true);
  expect(drawing().drawing).toEqual(document.root.drawing);
  expect(act('redo')).toBe(true);
  expect(drawing().frames[0].overrides[0].props.rotation).toBe(90);
});

it('учитывает поворот компонента при перетаскивании, разгруппирует без потери фигур', async () => {
  const { scene } = await open();
  const [box] = canvasLayout(store.getState().elements);
  expect(dragChange(box, 'move', { x: 0, y: 0 }, { x: 0, y: 40 }, false)).toEqual({ x: 60, y: 15 });
  await placeRustShape(scene, 'rectangle', 40, 100);
  expect(
    act(
      'group',
      canvasLayout(store.getState().elements).map((b) => b.key),
    ),
  ).toBe(true);
  expect(act({ rotation: 90 })).toBe(true);
  expect(act('ungroup')).toBe(true);
  expect(drawing().drawing.every((s) => !s.parent && !s.props.rotation)).toBe(true);
  expect(drawing().frames[0].overrides.map((o) => o.props.rotation)).toEqual([90, 90]);
  expect(store.getState().selectedIds).toHaveLength(2);
});

it('отклоняет изменения устаревшей группы и не затирает чужой стиль', async () => {
  const { elements } = await open();
  const key = elements.at(-1)!.key;
  store.setState({ rustFrames: new Map([[elements.find((e) => e.rustDrawing)!.key, null]]) });
  act({ w: 200 }, [key]);
  const latest = structuredClone(document);
  latest.root.drawing[0].props.color = 'red';
  const patch = () => collectRustPositionEdits(document, elements, store.getState().elements);
  expect(applyRustPositionEdits(latest, patch()).root.drawing[0].props).toMatchObject({
    color: 'red',
    w: 200,
  });
  act('delete', [key]);
  expect(() => applyRustPositionEdits(latest, patch())).toThrow('структура');
  store.setState({ isSaving: true });
  expect(act('undo')).toBe(false);
});

it('восстанавливает место удалённой фигуры и кадр после записи и undo', async () => {
  const { scene } = await open();
  await placeRustShape(scene, 'circle', 20, 60);
  const send = vi.fn<typeof fetch>().mockImplementation(async (_, init) => {
    const body = JSON.parse(String(init?.body));
    return Response.json({
      document: body.document,
      version: { versionNo: body.basedOnVersion + 1, kind: 'manual' },
    });
  });
  vi.stubGlobal('fetch', send);
  expect(await store.getState().exportScene()).toBe(true);
  const original = structuredClone(drawing());
  const key = store.getState().elements.find((el) => el.rustShape?.shape === 'old')!.key;
  expect(act('delete', [key])).toBe(true);
  expect(await store.getState().exportScene()).toBe(true);
  expect(drawing().frames[0].overrides).toHaveLength(0);
  expect(act('undo')).toBe(true);
  expect(await store.getState().exportScene()).toBe(true);
  expect(drawing()).toEqual(original);
});

it('ставит все встроенные фигуры и читает их из сохранённого документа', async () => {
  const { elements: baseline } = await open();
  let elements = baseline;
  for (const item of rustPalette) {
    const image =
      item.type === 'image' ? { src: 'data:image/png;base64,AAAA', w: 40, h: 60 } : undefined;
    const shape = makeRustShape(item.type as ElementType, place, 40, 100, image);
    expect(shape.props).toMatchObject({ x: 40, y: 60 });
    expect(shape.props).not.toHaveProperty('name');
    expect(shape.props).not.toHaveProperty('label');
    elements = insertRustShape(document.root, 2, elements, shape).elements;
  }
  const edits = collectRustPositionEdits(document, baseline, elements);
  const saved = applyRustPositionEdits(document, edits);
  const shapes = saved.root.drawing;
  expect(new Set(shapes.map((s) => s.key)).size).toBe(rustPalette.length + 1);
  expect(shapes.find((s) => s.kind === 'table')?.props.cells).toEqual([]);
  expect(shapes.find((s) => s.kind === 'progressBar')).toBeDefined();
  expect(document.root.drawing).toHaveLength(1);
  const result = await readRustScene({ document: saved, version: { versionNo: 8 } }, 1, 2);
  expect(result.elements.map((e) => e.key)).toEqual(elements.map((e) => e.key));
  expect(JSON.stringify(saved)).not.toContain('rustDrawing');
  expect(result.elements.find((e) => e.rustDrawing)?.rustDrawing?.drawing).toEqual(shapes);
});

it('сохраняет вставку вместе с координатами кадра и не дублирует при следующей записи', async () => {
  const { scene, elements } = await open();
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_, init) => {
    const body = JSON.parse(String(init?.body));
    return Response.json({
      document: body.document,
      version: { kind: 'manual', versionNo: body.basedOnVersion + 1 },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  expect(await placeRustShape(scene, 'circle', 40, 100)).toBe(true);
  const key = store.getState().selectedIds[0];
  setRustShapePosition(key, 'x', 55);
  setRustShapePosition(elements.at(-1)!.key, 'x', 77);
  expect(store.getState().isDirty).toBe(true);
  expect(await store.getState().exportScene()).toBe(true);
  const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
  expect(body).toMatchObject({ basedOnVersion: 7, saveKind: 'manual' });
  expect(body.document.root.frames[0].overrides[0].props.x).toBe(77);
  expect(body.document.root.drawing[1]).toMatchObject({ kind: 'circle', props: { x: 40, y: 60 } });
  expect(body.document.root.frames[0].overrides[1]).toEqual({
    shape: body.document.root.drawing[1].key,
    props: { x: 55 },
  });
  expect(store.getState()).toMatchObject({ isDirty: false, sceneVersion: 8, selectedIds: [key] });
  setRustShapePosition(key, 'x', 80);
  expect(await store.getState().exportScene({ silent: true, kind: 'AUTOSAVE' })).toBe(true);
  expect(store.getState().scene?.rustDocument?.root.drawing).toHaveLength(2);
});

it('переносит вставку на свежую версию без замены чужой фигуры', async () => {
  const { scene, elements } = await open();
  await placeRustShape(scene, 'text', 40, 100);
  const edits = collectRustPositionEdits(document, elements, store.getState().elements);
  const latest = structuredClone(document);
  latest.root.drawing.push({ key: 'other', kind: 'circle', props: {} });
  const merged = applyRustPositionEdits(latest, edits);
  expect(merged.root.drawing.map((s) => s.kind)).toEqual(['rectangle', 'circle', 'text']);
  expect(() => applyRustPositionEdits(merged, edits)).toThrow('таким ключом');
});

it('блокирует вставку при смене сцены, без права правки, в выпуске и во время записи', async () => {
  const { scene } = await open();
  const add = () => placeRustShape(scene, 'circle', 10, 20);
  store.setState({ sceneSource: 'release' });
  expect(await add()).toBe(false);
  store.setState({ sceneSource: 'draft', isSaving: true });
  expect(await add()).toBe(false);
  store.setState({ isSaving: false, scene: { ...scene, id: 5 } });
  expect(await add()).toBe(false);
  store.setState({
    scene,
    currentProject: {
      id: 1,
      name: 'Проект',
      access: { edit: false, operate: false, view: true, level: 1 },
    },
  });
  expect(await add()).toBe(false);
  expect(store.getState().isDirty).toBe(false);
});

it('сразу после создания схемы вставляет фигуру и компонент и сохраняет их без повторной загрузки', async () => {
  await open();
  const created = {
    ...document,
    name: 'Новая линия',
    root: { ...document.root, key: 'new-root', drawing: [], frames: [], initialFrame: undefined },
  };
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json(
        { document: created, version: { versionNo: 1, kind: 'manual' } },
        { headers: { 'X-Rust-Scene-Id': '3' } },
      ),
    )
    .mockImplementationOnce(async (_, init) =>
      Response.json({
        document: JSON.parse(String(init?.body)).document,
        version: { versionNo: 2, kind: 'manual' },
      }),
    );
  vi.stubGlobal('fetch', send);

  await store.getState().createScene(created.name);
  const { scene, elements, sceneVersion, isDirty } = store.getState();
  expect(scene?.id).toBe(3);
  expect(sceneVersion).toBe(1);
  expect(isDirty).toBe(false);
  expect(elements).toContainEqual(
    expect.objectContaining({ canvas: { width: 800, height: 600, background: undefined } }),
  );
  expect(elements.some((el) => el.rustShape)).toBe(false);
  expect(drawing().key).toBe('new-root');
  expect(store.temporal.getState().pastStates).toHaveLength(0);
  expect(await placeRustShape(scene!, 'rectangle', 40, 100)).toBe(true);
  expect(await placeRustNode(scene!, 'component', { x: 60, y: 120 })).toBe(true);
  expect(store.getState().isDirty).toBe(true);
  expect(await store.getState().exportScene()).toBe(true);

  expect(send.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'PUT']);
  const body = JSON.parse(String(send.mock.calls[1][1]?.body));
  expect(body.basedOnVersion).toBe(1);
  expect(body.document.root.key).toBe('new-root');
  expect(body.document.root.drawing).toMatchObject([{ kind: 'rectangle' }]);
  expect(body.document.root.children).toHaveLength(1);
  expect(store.getState()).toMatchObject({ sceneVersion: 2, isDirty: false });
});
