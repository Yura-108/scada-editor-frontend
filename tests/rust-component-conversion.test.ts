import { it, expect } from 'vitest';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import { readRustScene } from '@/core/project';
import { applyRustPositionEdits, collectRustPositionEdits, treeRoot } from '@/core/scene';
import {
  emptyComponent,
  componentTemplate,
  extractComponent,
  unpackComponent,
} from '@/modules/editor/lib/rustComponentConversion';
import { convertRustSelection } from '@/modules/editor/model/rustNodes';
import { useEditorStore as store } from '@/modules/editor/model/editorStore';
import { applyLoadedScene } from '@/modules/editor/model/editorStoreInternals';
import { runRustAction } from '@/modules/editor/model/rustCanvas';

const doc: SceneDocument = {
  v: 1,
  name: 'Линия',
  params: [],
  canvas: { w: 800, h: 600 },
  root: {
    key: 'root',
    name: 'Корень',
    place: { x: 50, y: 60, w: 800, h: 600, rotation: 90 },
    children: [],
    links: [],
    properties: [{ key: 'p', name: 'ST', tag: { relative: 'ST' }, valueType: 'int' }],
    internalTags: [],
    reactions: [],
    gestures: [],
    bindings: [],
    actions: [],
    initialFrame: 'on',
    frames: [
      {
        key: 'on',
        name: 'Пуск',
        overrides: [
          { shape: 'line', props: { x2: 165 } },
          { shape: 'label', props: { text: '{ST}' } },
        ],
      },
    ],
    drawing: [
      { key: 'group', kind: 'group', props: { x: 100, y: 150, w: 100, h: 60 } },
      {
        key: 'line',
        parent: 'group',
        kind: 'line',
        props: { x: 105, y: 155, x1: 105, y1: 155, x2: 140, y2: 160 },
      },
      { key: 'label', kind: 'text', props: { x: 200, y: 130, w: 80, h: 20 } },
      { key: 'poly', kind: 'polygon', props: { x: 300, y: 150, points: [0, 0, 20, 20, 0, 20] } },
    ],
  },
};
it('пересчитывает координаты группы и концов линии от компонента, переносит отличия кадров и свойства', () => {
  const root = structuredClone(doc.root);
  const c = extractComponent(root, ['group', 'label']);
  expect(c.place).toEqual({ x: 100, y: 130, w: 180, h: 80 });
  expect(c.drawing[1].props).toEqual({ x: 5, y: 25, x1: 5, y1: 25, x2: 40, y2: 30 });
  expect(c.frames[0].overrides[0]).toEqual({ shape: 'line', props: { x2: 65 } });
  expect(c.properties[0].name).toBe('ST');
  expect(c.properties[0].key).not.toBe('p');
  expect(root.frames[0].overrides).toEqual([]);
  expect(unpackComponent(root, c.key)).toEqual(['group', 'label']);
  expect(root.frames).toEqual(doc.root.frames);
  expect(root.properties).toEqual(doc.root.properties);
  expect(root.drawing.slice(1)).toEqual(doc.root.drawing.slice(0, 3));
});
it('оставляет точки локальными, сохраняет поворот и разрешает совпадение ключей', () => {
  const root = structuredClone(doc.root);
  const c = extractComponent(root, ['poly']);
  expect(c.drawing[0].props.points).toEqual([0, 0, 20, 20, 0, 20]);
  root.drawing.push({ key: 'poly', kind: 'circle', props: {} });
  c.place.rotation = 45;
  const [group] = unpackComponent(root, c.key);
  expect(root.drawing.at(-1)).toMatchObject({
    key: group,
    kind: 'group',
    props: { x: 300, y: 150, rotation: 45 },
  });
  expect(root.drawing.at(-2)?.key).not.toBe('poly');
  expect(root.drawing.at(-2)?.parent).toBe(group);
});
it('переносит дочерний компонент из повёрнутой обёртки в координаты родителя', () => {
  const root = structuredClone(doc.root);
  const wrapper = extractComponent(root, ['group']);
  wrapper.place.rotation = 90;
  const nested = emptyComponent(wrapper, { x: 10, y: 15, w: 100, h: 100, rotation: 20 });
  wrapper.children.push({ component: nested });
  unpackComponent(root, wrapper.key);
  expect(root.children).toEqual([{ component: nested }]);
  expect(nested.place).toMatchObject({ x: 85, y: 160, rotation: 110 });
});
it('создаёт независимую копию для палитры без устройства и смещения корня', () => {
  const c = structuredClone(doc.root);
  c.device = { absolute: 'Plant' };
  const template = componentTemplate(c, ' Шкала ');
  expect(template.root.place).toEqual({ x: 0, y: 0, w: 800, h: 600 });
  expect(template.root.device).toBeUndefined();
  expect(template.name).toBe('Шкала');
  template.root.drawing.length = 0;
  expect(c.drawing.length).toBe(4);
  expect(c.device).toEqual({ absolute: 'Plant' });
});
it('предотвращает потерю поведения и частичный перенос группы', () => {
  const root = structuredClone(doc.root);
  expect(() => extractComponent(root, ['line'])).toThrow(/целиком/);
  const c = extractComponent(root, ['group']);
  c.bindings.push({ key: 'b', name: 'Вид', enabled: true, code: 'return;', triggers: [] });
  expect(() => unpackComponent(root, c.key)).toThrow(/поведение/);
  expect(root.children).toHaveLength(1);
});
it('сохраняет преобразование через дерево сцены, поддерживает отмену и защищает просмотр', async () => {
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
  const selectedIds = entry.elements
    .filter((e) => e.rustShape && ['group', 'label'].includes(e.rustShape.shape))
    .map((e) => e.key);
  store.setState({
    selectedIds,
    isSaving: true,
    rustFrames: new Map([[entry.elements.find((e) => e.rustDrawing)!.key, null]]),
  });
  expect(convertRustSelection('extract')).toBe(false);
  store.setState({ isSaving: false });
  expect(convertRustSelection('extract')).toBe(true);
  const save = () =>
    applyRustPositionEdits(
      doc,
      collectRustPositionEdits(doc, entry.elements, store.getState().elements),
    );
  const componentIds = store.getState().selectedIds;
  expect(componentIds).toHaveLength(1);
  expect(store.getState().rustFrames.get(componentIds[0])).toBeNull();
  const saved = save();
  expect(saved.root.children).toHaveLength(1);
  expect(saved.root.drawing.map((s) => s.key)).toEqual(['poly']);
  expect(saved.root).toEqual(treeRoot(store.getState().elements));
  expect(runRustAction('undo')).toBe(true);
  expect(save()).toEqual(doc);
  expect(runRustAction('redo')).toBe(true);
  expect(save()).toEqual(saved);
  store.getState().selectMultiple(componentIds);
  expect(convertRustSelection('unpack')).toBe(true);
  expect(save().root.children).toHaveLength(0);
  expect(store.getState().selectedIds).toHaveLength(2);
  store.setState({ sceneSource: 'release' });
  expect(convertRustSelection('extract')).toBe(false);
});
