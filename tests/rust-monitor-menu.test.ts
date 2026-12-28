import { afterEach, expect, it } from 'vitest';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import { readRustScene } from '@/core/project';
import {
  applyRustPositionEdits,
  collectRustPositionEdits,
  rustMonitorMenuStyles,
} from '@/core/scene';
import { useEditorStore as store } from '@/modules/editor/model/editorStore';
import { applyLoadedScene } from '@/modules/editor/model/editorStoreInternals';
import { editComponent } from '@/modules/editor/model/editRustProperty';
import { runRustAction } from '@/modules/editor/model/rustCanvas';

const doc: SceneDocument = {
  v: 1,
  name: 'Линия',
  params: [],
  canvas: { w: 800, h: 600 },
  root: {
    key: 'root',
    name: 'Корень',
    place: { x: 0, y: 0, w: 800, h: 600 },
    children: [],
    links: [],
    properties: [],
    internalTags: [],
    reactions: [],
    gestures: [],
    bindings: [],
    actions: [],
    frames: [],
    drawing: [],
  },
};
const sizes = { width: 200, fontSize: 14, itemHeight: 32 };
async function setup(source = doc) {
  const entry = await readRustScene({ document: source, version: { versionNo: 7 } }, 4, 42);
  store.setState({
    currentProject: {
      id: 4,
      name: 'Станция',
      access: { edit: true, view: true, operate: false, level: 1 },
    },
    sceneSource: 'draft',
  });
  applyLoadedScene(entry.scene, 7, entry.elements);
  store.temporal.getState().clear();
  const node = entry.elements.find((e) => e.rustDrawing?.key === 'root')!;
  const save = (latest = source) =>
    applyRustPositionEdits(
      latest,
      collectRustPositionEdits(source, entry.elements, store.getState().elements),
    );
  return { node, save };
}
afterEach(() => store.setState(store.getInitialState()));
it('сохраняет переименование тега вместе с размерами меню без ложного конфликта', async () => {
  const base = structuredClone(doc);
  base.root.properties = [{ key: 'p', name: 'ST', tag: { relative: 'ST' }, valueType: 'int' }];
  const { node, save } = await setup(base);
  editComponent(node.key, base.root, (c) => ({
    ...c,
    monitorMenu: sizes,
    properties: [{ ...c.properties[0], name: 'Status' }],
  }));
  expect(save().root).toMatchObject({ properties: [{ name: 'Status' }], monitorMenu: sizes });
});
it('правка только меню сохраняется, отменяется и повторяется', async () => {
  const { node, save } = await setup();
  editComponent(node.key, doc.root, (c) => ({ ...c, monitorMenu: sizes }));
  expect(save().root.monitorMenu).toEqual(sizes);
  expect(store.getState().elements.find((e) => e.key === node.key)?.monitorMenu).toEqual(sizes);
  expect(runRustAction('undo')).toBe(true);
  expect(save()).toEqual(doc);
  expect(runRustAction('redo')).toBe(true);
  expect(save().root.monitorMenu).toEqual(sizes);
});
it('сброс всех размеров удаляет поле, сброс одного не стирает чужой шрифт', async () => {
  const base = structuredClone(doc);
  base.root.monitorMenu = { width: 180 };
  const { node, save } = await setup(base);
  editComponent(node.key, base.root, (c) => {
    const next = { ...c };
    delete next.monitorMenu;
    return next;
  });
  expect(save().root).not.toHaveProperty('monitorMenu');
  const latest = structuredClone(base);
  latest.root.monitorMenu = { width: 180, fontSize: 22 };
  expect(save(latest).root.monitorMenu).toEqual({ fontSize: 22 });
  latest.root.monitorMenu.width = 260;
  expect(() => save(latest)).toThrow(/меню монитора/);
  expect(latest.root.monitorMenu.width).toBe(260);
});
it('сохраняет размеры вложенного компонента отдельно и защищает просмотр версии', async () => {
  const base = structuredClone(doc);
  const child = { ...doc.root, key: 'child' };
  base.root.children = [{ component: child }];
  const { save } = await setup(base);
  const node = store.getState().elements.find((e) => e.rustDrawing?.key === 'child')!;
  store.setState({ isSaving: true });
  const edit = () => editComponent(node.key, child, (c) => ({ ...c, monitorMenu: sizes }));
  expect(edit).toThrow();
  store.setState({ isSaving: false, sceneSource: 'release' });
  expect(edit).toThrow();
  store.setState({ sceneSource: 'draft' });
  edit();
  expect(save().root.children[0]).toMatchObject({ component: { monitorMenu: sizes } });
  expect(save().root.monitorMenu).toBeUndefined();
});
it('ограничивает размеры меню в мониторе и допускает перенос подписей', () => {
  expect(rustMonitorMenuStyles()).toEqual({});
  expect(rustMonitorMenuStyles(sizes)).toMatchObject({
    panel: { width: 200 },
    item: { fontSize: 14, minHeight: 32, whiteSpace: 'normal' },
  });
  expect(rustMonitorMenuStyles({ width: 900, fontSize: 1, itemHeight: 1 })).toMatchObject({
    panel: { width: 600 },
    item: { fontSize: 10, minHeight: 24 },
  });
});
