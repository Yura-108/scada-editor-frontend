import { it, expect, afterEach, vi } from 'vitest';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import { DOCUMENT_BODY_LIMIT_BYTES } from '@/shared/contracts/rust/constants';
import { readRustScene } from '@/core/project';
import { useEditorStore as store } from '@/modules/editor/model/editorStore';
import { applyLoadedScene } from '@/modules/editor/model/editorStoreInternals';
import { checkFileSize, parseSceneFile } from '@/modules/editor/lib/rustSceneFile';
import { exportRustDocument, importRustDocument } from '@/modules/editor/model/rustSceneFile';
const doc: SceneDocument = {
  v: 1,
  name: 'Насосы',
  params: [],
  canvas: { w: 800, h: 600 },
  root: {
    key: 'root',
    name: 'Корень',
    place: { x: 0, y: 0, w: 800, h: 600 },
    links: [],
    internalTags: [],
    properties: [],
    actions: [],
    gestures: [],
    bindings: [],
    reactions: [],
    children: [],
    frames: [{ key: 'f', name: 'Кадр', overrides: [{ shape: 'a', props: { flipX: true } }] }],
    drawing: [{ kind: 'rectangle', key: 'a', props: { x: 20, y: 10 } }],
  },
};
const parse = (data: unknown) => parseSceneFile('\uFEFF' + JSON.stringify(data));
it('читает схему с BOM, кадрами, вложенными рисунками и ссылкой на шаблон', () => {
  const source = structuredClone(doc);
  source.root.children.push(
    { component: { ...doc.root, key: 'nested' } },
    {
      instance: {
        key: 'template',
        template: { id: 5, version: 2 },
        args: [],
        place: doc.root.place,
      },
    },
  );
  expect(parse(source)).toEqual({
    document: source,
    components: 2,
    figures: 2,
    instances: 1,
    scripts: 0,
  });
});
it('отклоняет чужой формат, неподдерживаемую версию и слишком большой файл', () => {
  for (const data of [
    null,
    [],
    { v: 1, root: doc.root },
    { document: doc },
    { ...doc, v: 2 },
    { ...doc, canvas: { w: 0, h: 5 } },
    { ...doc, root: {} },
  ])
    expect(() => parse(data)).toThrow();
  expect(() => parseSceneFile('[')).toThrow(/JSON/);
  expect(() => checkFileSize(DOCUMENT_BODY_LIMIT_BYTES + 1)).toThrow(/МиБ/);
  expect(() => checkFileSize(DOCUMENT_BODY_LIMIT_BYTES)).not.toThrow();
});
it('отклоняет циклы и повторные ключи фигур', () => {
  const source = structuredClone(doc);
  source.root.drawing = [
    { kind: 'group', key: 'a', parent: 'b', props: {} },
    { kind: 'group', key: 'b', parent: 'a', props: {} },
  ];
  expect(() => parse(source)).toThrow(/вложенность/);
  source.root.drawing = [doc.root.drawing[0], doc.root.drawing[0]];
  expect(() => parse(source)).toThrow();
});
async function setup() {
  const entry = await readRustScene({ document: doc, version: { versionNo: 7 } }, 4, 42);
  store.setState({
    currentProject: {
      id: 4,
      name: 'Станция',
      access: { edit: true, view: true, operate: false, level: 1 },
    },
    sceneSource: 'draft',
  });
  applyLoadedScene(entry.scene, 7, entry.elements);
  return store.getState().scene!;
}
afterEach(() => {
  vi.unstubAllGlobals();
  store.setState(store.getInitialState());
});
it('не отправляет документ при смене версии, несохранённых изменениях и просмотре выпуска', async () => {
  const scene = await setup();
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  expect(exportRustDocument()).toEqual(doc);
  await expect(importRustDocument(scene, 6, doc)).rejects.toThrow();
  store.setState({ isDirty: true });
  await expect(importRustDocument(scene, 7, doc)).rejects.toThrow();
  store.setState({ isDirty: false, sceneSource: 'release' });
  expect(() => exportRustDocument()).toThrow();
  await expect(importRustDocument(scene, 7, doc)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
it('останавливает замену до PUT при недоступной версии шаблона', async () => {
  const scene = await setup();
  const request = vi.fn().mockResolvedValue(new Response('', { status: 404 }));
  vi.stubGlobal('fetch', request);
  const source = structuredClone(doc);
  source.root.children.push({
    instance: { key: 'x', place: doc.root.place, template: { id: 8, version: 2 }, args: [] },
  });
  await expect(importRustDocument(scene, 7, source)).rejects.toThrow(/шаблон/);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('/api/editor/rust/templates/8/versions/2');
  expect(store.getState().scene).toBe(scene);
});
