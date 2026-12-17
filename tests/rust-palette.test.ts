import { afterEach, expect, it, vi } from 'vitest';
import { readRustScene } from '@/core/project';
import {
  collectRustPositionEdits,
  applyRustPositionEdits,
  insertRustShape,
  type ElementType,
} from '@/core/scene';
import { makeRustShape, rustPalette } from '@/modules/editor/lib/rustPalette';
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
  return entry;
};
afterEach(() => {
  vi.unstubAllGlobals();
  store.setState(store.getInitialState());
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
  expect(result.elements.some((e) => e.rustInsertion)).toBe(false);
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
  expect(body.document.root.drawing[1]).toMatchObject({ kind: 'circle', props: { x: 55, y: 60 } });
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
