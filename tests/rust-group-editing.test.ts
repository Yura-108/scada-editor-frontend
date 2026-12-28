import { flipDrawing } from '@/modules/editor/lib/rustFlip';
import { editRustLayer } from '@/modules/editor/model/rustNodes';
import { changeLayer } from '@/modules/editor/lib/rustLayers';
import { it, expect, afterEach } from 'vitest';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import { readRustScene } from '@/core/project';
import { applyRustPositionEdits, collectRustPositionEdits } from '@/core/scene';
import { useEditorStore as store } from '@/modules/editor/model/editorStore';
import { applyLoadedScene } from '@/modules/editor/model/editorStoreInternals';
import { runRustAction } from '@/modules/editor/model/rustCanvas';
import { enterRustGroup, leaveRustGroup } from '@/modules/editor/model/rustGroup';
import {
  canvasLayout,
  dragChange,
  hitBox,
  selectionBox,
} from '@/modules/editor/lib/rustCanvasLayout';

const doc: SceneDocument = {
  v: 1,
  name: 'Линия',
  params: [],
  canvas: { w: 800, h: 600 },
  root: {
    key: 'root',
    name: 'Корень',
    place: { x: 10, y: 20, w: 800, h: 600, rotation: 90 },
    children: [],
    links: [],
    properties: [],
    internalTags: [],
    reactions: [],
    gestures: [],
    bindings: [],
    actions: [],
    frames: [],
    drawing: [
      { key: 'outer', kind: 'group', props: { x: 100, y: 50, w: 200, h: 180, rotation: -90 } },
      {
        key: 'inner',
        parent: 'outer',
        kind: 'group',
        props: { x: 120, y: 80, w: 110, h: 60, rotation: 90 },
      },
      { key: 'a', parent: 'inner', kind: 'rectangle', props: { x: 125, y: 90, w: 20, h: 15 } },
      { key: 'b', parent: 'inner', kind: 'rectangle', props: { x: 155, y: 110, w: 20, h: 15 } },
      { key: 'hidden', parent: 'inner', kind: 'rectangle', props: { visible: false } },
      { key: 'outside', kind: 'circle', props: { x: 200, y: 200 } },
    ],
  },
};
async function setup() {
  const entry = await readRustScene({ document: doc, version: { versionNo: 7 } }, 7, 70);
  store.setState({
    currentProject: {
      id: 7,
      name: 'Проект',
      access: { edit: true, view: true, operate: false, level: 1 },
    },
    sceneSource: 'draft',
  });
  applyLoadedScene(entry.scene, 7, entry.elements);
  store.temporal.getState().clear();
  const id = (key: string) => entry.elements.find((e) => e.rustShape?.shape === key)!.key;
  const layout = () => canvasLayout(store.getState().elements, store.getState().activeGroupKey);
  const save = () =>
    applyRustPositionEdits(
      doc,
      collectRustPositionEdits(doc, entry.elements, store.getState().elements),
    );
  return { id, layout, save };
}
afterEach(() => store.setState(store.getInitialState()));
it('открывает только прямых детей и выходит по одному уровню без изменения схемы', async () => {
  const { id, layout, save } = await setup();
  expect(layout().map((b) => b.key)).toEqual([id('outer'), id('outside')]);
  enterRustGroup(id('outer'));
  expect(layout().map((b) => b.key)).toEqual([id('inner')]);
  enterRustGroup(id('inner'));
  expect(layout().map((b) => b.key)).toEqual([id('a'), id('b')]);
  leaveRustGroup();
  expect(store.getState()).toMatchObject({
    activeGroupKey: id('outer'),
    selectedIds: [id('inner')],
  });
  leaveRustGroup();
  expect(store.getState()).toMatchObject({
    activeGroupKey: null,
    selectedIds: [id('outer')],
    isDirty: false,
  });
  expect(store.temporal.getState().pastStates).toHaveLength(0);
  expect(save()).toEqual(doc);
});
it('учитывает повороты всех предков при выборе, переносе и изменении размера', async () => {
  const { id, layout, save } = await setup();
  store.getState().select(id('a'));
  const items = layout();
  const a = items[0];
  expect(a.x).toBeCloseTo(-30);
  expect(a.y).toBeCloseTo(155);
  expect(a.parentAngle).toBe(90);
  expect(hitBox(items, [], { x: -36, y: 160 }, 1)?.box.key).toBe(id('a'));
  expect(runRustAction(dragChange(a, 'move', { x: 0, y: 0 }, { x: -10, y: 20 }, true))).toBe(true);
  const moved = layout()[0];
  expect(moved.x).toBeCloseTo(-40);
  expect(runRustAction(dragChange(moved, 'size', moved, { x: -70, y: 215 }, true))).toBe(true);
  const root = save().root;
  expect(root.drawing[2].props).toMatchObject({ x: 145, y: 100, w: 40, h: 30 });
  expect(root.drawing[1]).toEqual(doc.root.drawing[1]);
  expect(root.drawing[3]).toEqual(doc.root.drawing[3]);
});
it('перемещает выделение относительно группы один раз и отменяет перенос', async () => {
  const { id, layout, save } = await setup();
  store.getState().selectMultiple([id('b'), id('a')]);
  const box = selectionBox(layout());
  expect(runRustAction({ x: box.x + 7, y: box.y - 2 })).toBe(true);
  const drawing = save().root.drawing;
  expect(drawing[2].props).toMatchObject({ x: 132, y: 88 });
  expect(drawing[3].props).toMatchObject({ x: 162, y: 108 });
  expect(runRustAction('undo')).toBe(true);
  expect(save()).toEqual(doc);
  store.getState().select(id('outside'));
  expect(store.getState().activeGroupKey).toBeNull();
});
it('не входит в примитивы, компоненты и группы при просмотре или сохранении', async () => {
  const { id } = await setup();
  enterRustGroup(id('a'));
  enterRustGroup(store.getState().elements.find((e) => e.rustDrawing)!.key);
  expect(store.getState().activeGroupKey).toBeNull();
  store.setState({ isSaving: true });
  enterRustGroup(id('outer'));
  expect(store.getState().activeGroupKey).toBeNull();
  store.setState({ isSaving: false, sceneSource: 'release' });
  enterRustGroup(id('outer'));
  expect(store.getState().activeGroupKey).toBeNull();
});
it('сохраняет порядок слоя, отменяет и повторяет изменение', async () => {
  const { id, layout, save } = await setup();
  store.getState().select(id('outside'));
  expect(editRustLayer('back')).toBe(true);
  expect(layout()[0].key).toBe(id('outside'));
  expect(save().root.drawing.at(-1)?.props.zIndex).toBe(-1);
  expect(runRustAction('undo')).toBe(true);
  expect(save()).toEqual(doc);
  expect(runRustAction('redo')).toBe(true);
  expect(editRustLayer('front')).toBe(true);
  expect(layout().at(-1)?.key).toBe(id('outside'));
  store.setState({ sceneSource: 'release' });
  expect(editRustLayer('back')).toBe(false);
});
it('переносит во вложенную группу без сдвига, не даёт создать цикл', async () => {
  const { id, layout, save } = await setup();
  const outside = layout().at(-1)!;
  const before = canvasLayout(store.getState().elements, id('inner'))[0];
  store.getState().select(id('outer'));
  expect(editRustLayer({ group: 'inner' })).toBe(false);
  store.getState().select(id('outside'));
  expect(editRustLayer({ group: 'inner' })).toBe(true);
  expect(save().root.drawing.at(-1)?.parent).toBe('inner');
  for (const original of [outside, before]) {
    const now = layout().find((b) => b.key === original.key)!;
    expect(now.x).toBeCloseTo(original.x);
    expect(now.y).toBeCloseTo(original.y);
    expect(now.rotation).toBeCloseTo(original.rotation);
  }
  expect(runRustAction('undo')).toBe(true);
  expect(save()).toEqual(doc);
});
it('пересчитывает повороты в каждом кадре при выходе из группы', () => {
  const c = structuredClone(doc.root);
  c.frames = [
    { key: 'other', name: 'Другой', overrides: [{ shape: 'outer', props: { rotation: 0 } }] },
  ];
  changeLayer(c, ['a', 'b'], false, { group: null });
  expect(c.drawing[2].parent).toBeUndefined();
  expect(c.drawing[2].props.rotation).toBe(0);
  expect(c.frames[0].overrides.find((o) => o.shape === 'a')?.props.rotation).toBe(90);
});
it('учитывает компоненты и сохраняет порядок внутри выделения независимо от порядка кликов', () => {
  const c = structuredClone(doc.root);
  c.children = [{ component: { ...doc.root, key: 'sub', zIndex: 12, drawing: [] } }];
  changeLayer(c, ['outside', 'outer'], false, 'front');
  expect(c.drawing[0].props.zIndex).toBe(13);
  expect(c.drawing.at(-1)?.props.zIndex).toBe(14);
  changeLayer(c, ['sub'], true, 'front');
  expect(c.children[0]).toMatchObject({ component: { zIndex: 15 } });
  expect(c.drawing[1].props.zIndex).toBeUndefined();
});
it('отражает несколько фигур вокруг общего центра и записывает один шаг истории', async () => {
  const { id, save } = await setup();
  store.getState().selectMultiple([id('a'), id('b')]);
  expect(runRustAction('flipX')).toBe(true);
  const result = save().root.drawing;
  expect(result[2].props).toMatchObject({ x: 155, y: 90, flipX: true });
  expect(result[3].props).toMatchObject({ x: 125, y: 110, flipX: true });
  expect(result[4]).toEqual(doc.root.drawing[4]);
  expect(runRustAction('undo')).toBe(true);
  expect(save()).toEqual(doc);
  expect(runRustAction('redo')).toBe(true);
  expect(runRustAction('flipX')).toBe(true);
  expect(save()).toEqual(doc);
  store.setState({ sceneSource: 'release' });
  expect(runRustAction('flipY')).toBe(false);
});
it('отражает вложенные повёрнутые группы и сохраняет локальную геометрию линий', () => {
  const c = structuredClone(doc.root);
  c.drawing[2].kind = 'line';
  Object.assign(c.drawing[2].props, { x1: 125, y1: 90, x2: 145, y2: 105, arrowEnd: true });
  const next = flipDrawing(c, undefined, ['outer'], 'flipY');
  expect(next.drawing[0].props.rotation).toBe(90);
  expect(next.drawing[1].props.rotation).toBe(-90);
  const line = next.drawing[2].props;
  expect(line).toMatchObject({ flipY: true, arrowEnd: true });
  expect(line.x1).toBe(line.x);
  expect(line.y2! - line.y!).toBe(15);
  expect(next.drawing[5]).toEqual(c.drawing[5]);
  expect(flipDrawing(next, undefined, ['outer'], 'flipY')).toEqual(c);
  expect(() => flipDrawing(c, undefined, ['inner', 'a'], 'flipX')).toThrow(/уровня/);
});
it('оставляет явный ноль при переносе из ненулевой позиции базы в кадре', () => {
  const c = structuredClone(doc.root);
  c.drawing = [
    { kind: 'rectangle', key: 'a', props: { w: 20, h: 10 } },
    { kind: 'rectangle', key: 'b', props: { x: 40, w: 20, h: 10 } },
  ];
  c.frames = [{ key: 'f', name: 'Кадр', overrides: [] }];
  const next = flipDrawing(c, 'f', ['a', 'b'], 'flipX');
  expect(next.frames[0].overrides.find((o) => o.shape === 'b')?.props.x).toBe(0);
  expect(flipDrawing(next, 'f', ['a', 'b'], 'flipX')).toEqual(c);
});
it('в кадре отменяет отражение базы и убирает отличие при повторном отражении', () => {
  const c = structuredClone(doc.root);
  c.drawing[2].props.flipX = true;
  c.frames = [{ key: 'f', name: 'Кадр', overrides: [{ shape: 'a', props: { color: 'red' } }] }];
  const next = flipDrawing(c, 'f', ['a'], 'flipX');
  expect(next.drawing).toEqual(c.drawing);
  expect(next.frames[0].overrides[0].props).toEqual({ color: 'red', flipX: false });
  expect(flipDrawing(next, 'f', ['a'], 'flipX')).toEqual(c);
});
