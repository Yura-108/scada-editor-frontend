import { afterEach, it, expect, vi } from 'vitest';
import { readRustScene } from '@/core/project';
import {
  renderRustScene,
  templateParams,
  collectRustPositionEdits,
  applyRustPositionEdits,
  treeRoot,
} from '@/core/scene';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { TemplateDocument } from '@/shared/contracts/rust/TemplateDocument';
import { useEditorStore as store } from '@/modules/editor/model/editorStore';
import { applyLoadedScene } from '@/modules/editor/model/editorStoreInternals';
import { editRustNode, placeRustNode } from '@/modules/editor/model/rustNodes';
import { runRustAction as act } from '@/modules/editor/model/rustCanvas';
import { placeRustShape } from '@/modules/editor/model/placeRustShape';
import { editRustProperty } from '@/modules/editor/model/editRustProperty';
import { enterRustGroup, leaveRustGroup } from '@/modules/editor/model/rustGroup';
import {
  canvasLayout,
  canvasScope,
  hitBox,
  dragChange,
  containsPoint,
} from '@/modules/editor/lib/rustCanvasLayout';
import { changeNode, validateTree } from '@/modules/editor/lib/rustNodes';
const place = { x: 0, y: 0, w: 800, h: 600 };
const document: SceneDocument = {
  v: 1,
  name: 'Линия',
  params: [],
  canvas: { w: 800, h: 600 },
  root: {
    key: 'root',
    name: 'Корень',
    place,
    children: [],
    links: [],
    properties: [],
    internalTags: [],
    reactions: [],
    actions: [],
    gestures: [],
    bindings: [],
    frames: [],
    drawing: [],
  },
};
const ref = { id: 8, version: 3 };
const template: TemplateDocument = {
  v: 1,
  name: 'Насос',
  params: [
    {
      name: 'rate',
      label: 'Расход',
      key: 'p',
      target: { kind: 'tagDefault', component: 'root', tag: 'tag' },
    },
  ],
  root: {
    ...document.root,
    place: { ...place, w: 120, h: 80 },
    internalTags: [
      {
        key: 'tag',
        name: 'rate',
        valueType: 'int',
        default: 7,
        storage: { kind: 'transient' },
        writers: [{ kind: 'operator', level: 2 }],
      },
    ],
    drawing: [{ kind: 'text', key: 's', props: { text: '{rate}' } }],
  },
};
const version = { versionNo: 7 };
async function open() {
  const entry = await readRustScene({ document, version }, 1, 2);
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
}
const current = () => store.getState().elements;
const selected = () => store.getState().selectedIds[0];
afterEach(() => {
  vi.unstubAllGlobals();
  store.setState({ scene: null, elements: [], selectedIds: [], isSaving: false });
});
it('сохраняет правки фигур до и после поворота родителя, удаляет и возвращает поддерево', async () => {
  const { scene, elements } = await open();
  expect(await placeRustNode(scene, 'component', { x: 200, y: 100 })).toBe(true);
  const id = selected();
  expect(editRustNode(id, { place: { rotation: 90 }, label: 'Бак' })).toBe(true);
  expect(await placeRustShape(scene, 'rectangle', 160, 120, id)).toBe(true);
  expect(editRustProperty(selected(), { style: { color: 'red' } })).toBe(true);
  expect(await placeRustNode(scene, 'component', { x: 100, y: 160 }, id)).toBe(true);
  const inner = selected();
  expect(editRustNode(inner, { label: 'Труба', device: { relative: 'Pipe' } })).toBe(true);
  expect(await placeRustShape(scene, 'circle', 80, 200, inner)).toBe(true);
  const changes = collectRustPositionEdits(document, elements, current());
  const saved = applyRustPositionEdits(document, changes);
  expect(saved.root.children[0]).toMatchObject({
    component: {
      name: 'Бак',
      drawing: [{ props: { color: 'red', x: 20, y: 40 } }],
      children: [
        {
          component: {
            name: 'Труба',
            device: { relative: 'Pipe' },
            place: { x: 60, y: 100 },
            drawing: [{ props: { x: 40, y: 20 } }],
          },
        },
      ],
    },
  });
  expect(document.root.children).toEqual([]);
  expect(act('delete', [id])).toBe(true);
  expect(treeRoot(current()).children).toHaveLength(0);
  expect(act('undo')).toBe(true);
  expect(treeRoot(current())).toEqual(saved.root);
  const fresh = await renderRustScene(saved, 2, vi.fn());

  expect(applyRustPositionEdits(saved, collectRustPositionEdits(saved, fresh, current()))).toEqual(
    saved,
  );
});
it('выбирает целое поддерево, входит по одному уровню и переносит в координатах родителя', async () => {
  const { scene, elements } = await open();
  await placeRustNode(scene, 'component', { x: 200, y: 100 });
  const outer = selected();
  editRustNode(outer, { place: { rotation: 90, w: 50, h: 50 } });
  await placeRustNode(scene, 'component', { x: 100, y: 160 }, outer);
  const inner = selected();
  await placeRustShape(scene, 'rectangle', 80, 200, inner);
  const shape = selected();
  const scope = () => canvasScope(current(), store.getState().activeGroupKey);
  const point = { x: 70, y: 210 };
  const hit = () => hitBox(scope().boxes, [], point, 1)?.box;
  expect(store.getState().activeGroupKey).toBe(inner);
  expect(hit()?.key).toBe(shape);
  leaveRustGroup();
  expect(selected()).toBe(inner);
  expect(store.getState().activeGroupKey).toBe(outer);
  expect(containsPoint(scope().container!, point)).toBe(true);
  expect(containsPoint(scope().container!, { x: 500, y: 500 })).toBe(false);
  leaveRustGroup();
  expect(selected()).toBe(outer);
  expect(store.getState().activeGroupKey).toBeNull();
  expect(scope().boxes.map((b) => b.key)).toEqual([outer]);
  expect(hit()?.key).toBe(outer);
  enterRustGroup(inner);
  expect(store.getState().activeGroupKey).toBeNull();
  const before = current();
  enterRustGroup(outer);
  expect(hit()?.key).toBe(inner);
  enterRustGroup(inner);
  expect(hit()?.key).toBe(shape);
  leaveRustGroup();
  expect(current()).toBe(before);
  const box = hit()!;
  const child = before.find((e) => e.key === inner)!.rustDrawing!;
  expect(act(dragChange(box, 'move', point, { x: 50, y: 250 }, true))).toBe(true);
  const saved = applyRustPositionEdits(
    document,
    collectRustPositionEdits(document, elements, current()),
  );
  expect(saved.root.children[0]).toMatchObject({
    component: {
      place: { x: 200, y: 100 },
      children: [{ component: { ...child, place: { ...child.place, x: 100, y: 120 } } }],
    },
  });
  expect(store.getState().activeGroupKey).toBe(outer);
  expect(act('undo')).toBe(true);
  expect(treeRoot(current())).toEqual(treeRoot(before));
});
it('изолирует параметры экземпляров, не разворачивает шаблон в PUT', async () => {
  const { scene, elements } = await open();
  const get = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ version: { versionNo: 3 }, document: template }));
  vi.stubGlobal('fetch', get);
  expect(await placeRustNode(scene, ref, { x: 20, y: 20 })).toBe(true);
  const first = selected();
  expect(await placeRustNode(scene, ref, { x: 300, y: 20 })).toBe(true);
  expect(get).toHaveBeenCalledTimes(1);
  expect(templateParams(template)[0]).toMatchObject({ name: 'rate', type: 'int', value: 7 });
  expect(
    editRustNode(first, { place: { w: 240 }, label: 'А', args: [{ param: 'rate', value: 0 }] }),
  ).toBe(true);
  expect(canvasLayout(current())).toHaveLength(2);
  enterRustGroup(first);
  expect(store.getState().activeGroupKey).toBeNull();
  expect(
    current()
      .filter((e) => e.type === 'text')
      .map((e) => 'text' in e && e.text),
  ).toEqual(['0', '7']);
  expect(current().some((e) => e.rustShape)).toBe(false);
  const saved = applyRustPositionEdits(
    document,
    collectRustPositionEdits(document, elements, current()),
  );
  expect(saved.root.children[0]).toMatchObject({
    instance: { template: ref, place: { w: 240 }, label: 'А', args: [{ param: 'rate', value: 0 }] },
  });
  expect(JSON.stringify(saved)).not.toContain('internalTags":[{');
  expect(template.root.internalTags[0].default).toBe(7);
});
it('переносит узел в другой компонент, не допускает циклы, дублирует с новыми ключами', async () => {
  const { scene } = await open();
  await placeRustNode(scene, 'component', { x: 20, y: 20 });
  const first = selected(),
    key = current().find((e) => e.key === first)!.rustDrawing!.key;
  await placeRustNode(scene, 'component', { x: 300, y: 20 });
  expect(editRustNode(selected(), { parent: key })).toBe(true);
  const child = current().find((e) => e.key === selected())!.rustDrawing!.key;
  expect(() =>
    changeNode(structuredClone(treeRoot(current())), 'root', key, { parent: child }),
  ).toThrow();
  expect(act('duplicate', [first])).toBe(true);
  const root = treeRoot(current());
  expect(root.children).toHaveLength(2);
  validateTree(root);
});
it('не перезаписывает поддерево при параллельной правке', async () => {
  const { scene, elements } = await open();
  await placeRustNode(scene, 'component', { x: 20, y: 20 });
  const changes = collectRustPositionEdits(document, elements, current());
  const latest = structuredClone(document);
  latest.root.children.push({ instance: { template: ref, key: 'other', place, args: [] } });
  expect(() => applyRustPositionEdits(latest, changes)).toThrow(/компоненты/);
});
it('не меняет схему после ухода из редактора или во время сохранения', async () => {
  const { scene } = await open();
  store.setState({ isSaving: true });
  expect(await placeRustNode(scene, 'component', { x: 0, y: 0 })).toBe(false);
  store.setState({ isSaving: false });
  vi.stubGlobal('fetch', async () => {
    store.setState({ scene: null });
    return Response.json({ version: { versionNo: 3 }, document: template });
  });
  expect(await placeRustNode(scene, ref, { x: 0, y: 0 })).toBe(false);
  expect(treeRoot(current()).children).toHaveLength(0);
});
