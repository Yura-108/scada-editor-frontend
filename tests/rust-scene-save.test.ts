import { readRustScene } from '@/core/project';
import { useEditorStore } from '@/modules/editor/model/editorStore';
import { applyLoadedScene } from '@/modules/editor/model/editorStoreInternals';
import { setRustShapePosition } from '@/modules/editor/model/saveRustDraft';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GET as getSettings,
  PUT as putSettings,
} from '@/app/api/editor/projects/[projectId]/settings/route';
import { saveRustSettings } from '@/modules/editor/api/rustProjectSettings';
import { PUT } from '@/app/api/editor/scene/[id]/route';
import {
  resolveMonitorView,
  applyRustPositionEdits,
  collectRustPositionEdits,
  renderRustScene,
} from '@/core/scene';
import type { MergeReport } from '@/shared/contracts/rust/MergeReport';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import { requestSaveRustScene } from '@/modules/editor/api/saveRustScene';

const scene: SceneDocument = {
  v: 1,
  name: 'Линия',
  params: [],
  canvas: { w: 800, h: 600, background: '#ff00bb' },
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
    actions: [{ key: 'action', name: 'Стоп', script: 'return', level: 2, inMenu: true, args: [] }],
    initialFrame: 'frame',
    frames: [{ key: 'frame', name: 'Стоп', overrides: [{ shape: 'target', props: { x: 40 } }] }],
    drawing: [
      { key: 'group', kind: 'group', props: { x: 10, y: 20 } },
      {
        key: 'target',
        kind: 'rectangle',
        parent: 'group',
        props: { x: 25, y: 50, color: '#222211' },
      },
    ],
  },
};

const version = { versionNo: 7, kind: 'manual', createdAt: '2026-12-08T10:00:00Z' };
const doc = { document: scene, basedOnVersion: 6, saveKind: 'manual' } as const;

async function editsFromDocument() {
  const elements = await renderRustScene(scene, 70, () => {
    throw new Error('Шаблон не ожидался');
  });
  const next = elements.map((el) =>
    el.rustShape?.shape === 'target' ? { ...el, x: 33, y: 38 } : el,
  );
  return collectRustPositionEdits(scene, elements, next);
}

it('сохраняет ручную версию после авто с документом сервера и не дублирует её', async () => {
  const entry = await readRustScene({ document: scene, version }, 7, 70);
  useEditorStore.setState({
    currentProject: {
      id: 7,
      name: 'Проект',
      access: { edit: true, view: true, operate: false, level: 1 },
    },
    sceneSource: 'draft',
  });
  applyLoadedScene(entry.scene, 7, entry.elements);
  setRustShapePosition(entry.elements.find((e) => e.rustShape?.shape === 'target')!.key, 'x', 55);
  const document = structuredClone(scene);
  document.name = 'После нормализации';
  const merge: MergeReport = {
    baseVersion: 8,
    mergedWithVersion: 9,
    changes: [
      {
        change: 'reorder_dropped',
        label: 'Фигуры',
        entity: 'drawing',
        author: 'operator',
        node: 'root',
        items: [{ list: 'drawing' }],
      },
    ],
  };
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        version: { ...version, versionNo: 8, kind: 'autosave' },
        document,
        warnings: [{ field: 'document.root.children[3]', message: 'Имя занято' }, null],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ version: { ...version, versionNo: 10 }, document, merge }),
    );
  vi.stubGlobal('fetch', fetchMock);
  const save = useEditorStore.getState().exportScene;
  const auto = { silent: true, kind: 'AUTOSAVE' } as const;
  expect(await save(auto)).toBe(true);
  expect(useEditorStore.getState().scene?.rustValidation).toEqual({
    warning: true,
    issues: [{ field: 'document.root.children[3]', message: 'Имя занято' }],
  });
  expect(useEditorStore.getState().isDirty).toBe(false);
  expect(await save(auto)).toBe(false);
  expect(await save()).toBe(true);
  expect(useEditorStore.getState().scene?.rustValidation).toBeUndefined();
  expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
    document,
    basedOnVersion: 8,
    saveKind: 'manual',
  });
  expect(useEditorStore.getState().scene).toMatchObject({
    rustVersionKind: 'manual',
    rustMerge: merge,
    version: 10,
  });
  expect(await save()).toBe(false);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('снимает предупреждения при следующем авто и оставляет черновик при отказе ручной записи', async () => {
  const entry = await readRustScene({ document: scene, version }, 7, 70);
  useEditorStore.setState({
    currentProject: {
      id: 7,
      name: 'Проект',
      access: { edit: true, view: true, operate: false, level: 1 },
    },
    sceneSource: 'draft',
  });
  applyLoadedScene(entry.scene, 7, entry.elements);
  const change = (x: number) =>
    setRustShapePosition(entry.elements.find((e) => e.rustShape?.shape === 'target')!.key, 'x', x);
  const issues = [
    { field: 'document.root.children[5]', message: 'Неизвестный узел' },
    { field: 'document.root.children[6]', message: 'Другой автор' },
  ];
  const auto = (versionNo: number, warnings?: typeof issues) =>
    Response.json({
      document: scene,
      version: { ...version, versionNo, kind: 'autosave' },
      warnings,
    });
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(auto(8, issues))
      .mockResolvedValueOnce(auto(9, [issues[1]]))
      .mockResolvedValueOnce(auto(10))
      .mockResolvedValueOnce(
        Response.json(
          {
            code: 'validation_failed',
            type: 'urn:scada:problem:validation_failed',
            errors: issues,
          },
          { status: 400 },
        ),
      ),
  );
  const state = useEditorStore.getState;
  for (const [x, expected] of [
    [48, issues],
    [58, [issues[1]]],
    [68, undefined],
  ] as const) {
    change(x);
    expect(await state().exportScene({ silent: true, kind: 'AUTOSAVE' })).toBe(true);
    expect(state().scene?.rustValidation?.issues).toEqual(expected);
    expect(state().isDirty).toBe(false);
  }
  change(78);
  expect(await state().exportScene()).toBe(false);
  expect(state().isDirty).toBe(true);
  expect(state().sceneVersion).toBe(10);
  expect(state().scene?.rustValidation).toEqual({ warning: false, issues });
});
afterEach(() => {
  useEditorStore.setState(useEditorStore.getInitialState());
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('вид монитора Rust', () => {
  const view = { x: -20.5, y: 80, w: 320.5, h: 420 };
  it('сохраняет область отдельно от рисунка и удаляет поле при снятии фиксации', async () => {
    const entry = await readRustScene({ document: scene, version }, 7, 70);
    const baseline = entry.elements!;
    const changed = baseline.map((el, i) => (i === 0 ? { ...el, monitorView: view } : el));
    const edits = collectRustPositionEdits(scene, baseline, changed);
    const latest = { ...scene, canvas: { ...scene.canvas, background: '#333333' } };
    const saved = applyRustPositionEdits(latest, edits);
    expect(saved).toEqual({ ...latest, canvas: { ...latest.canvas, monitorView: view } });
    const reloaded = (await readRustScene({ document: saved, version }, 7, 70)).elements!;
    expect(resolveMonitorView(reloaded)).toEqual(view);
    const cleared = collectRustPositionEdits(
      saved,
      reloaded,
      reloaded.map((el, i) => {
        if (i) return el;
        const copy = { ...el } as typeof el & { monitorView?: typeof view };
        delete copy.monitorView;
        return copy;
      }),
    );
    expect(applyRustPositionEdits(saved, cleared)).toEqual(latest);
    expect(() =>
      applyRustPositionEdits(
        { ...saved, canvas: { ...saved.canvas, monitorView: { ...view, y: 30 } } },
        cleared,
      ),
    ).toThrow('Вид монитора изменился');
  });
  it('оставляет серверный вид при изменении только фигуры', async () => {
    const latest = { ...scene, canvas: { ...scene.canvas, monitorView: view } };
    expect(applyRustPositionEdits(latest, await editsFromDocument()).canvas).toEqual(latest.canvas);
  });
  it('отклоняет пустую область', async () => {
    const els = (await readRustScene({ document: scene, version }, 7, 70)).elements!;
    expect(() =>
      collectRustPositionEdits(
        scene,
        els,
        els.map((el, i) => (i ? el : { ...el, monitorView: { ...view, w: 0 } })),
      ),
    ).toThrow();
  });
});

describe('координаты черновика Rust', () => {
  it.each(['insert', 'remove', 'style'] as const)(
    'отклоняет неподдерживаемую правку %s вместе с координатами',
    async (kind) => {
      const source = await renderRustScene(scene, 70, () => {
        throw new Error('Шаблон не ожидался');
      });
      const target = source.find((el) => el.rustShape?.shape === 'target')!;
      const changed = source.map((el) => (el === target ? { ...el, x: el.x + 10 } : el));
      if (kind === 'insert') changed.push({ ...target, key: 'other' });
      if (kind === 'remove') changed.splice(source.indexOf(target), 1);
      if (kind === 'style')
        changed[source.indexOf(target)] = { ...changed[source.indexOf(target)], bg: '#fff' };
      expect(() => collectRustPositionEdits(scene, source, changed)).toThrow(
        'Локальные правки остались на холсте',
      );
    },
  );
  it('пишет X начального кадра и базовый Y, сохраняя исходные данные', async () => {
    const edits = await editsFromDocument();
    const next = applyRustPositionEdits(scene, edits);
    const expected = structuredClone(scene);
    expected.root.frames[0].overrides[0].props.x = 43;
    expected.root.drawing[1].props.y = 58;
    expect(next).toEqual(expected);
    expect(scene.root.drawing[1].props.y).toBe(50);
  });

  it('после вставки на сервере переносит координаты по ключам фигуры и отличия кадра', async () => {
    const edits = await editsFromDocument();
    const latest = structuredClone(scene);
    latest.root.drawing.unshift({ key: 'new', kind: 'rectangle', props: { x: 1, y: 2 } });
    latest.root.frames[0].overrides.unshift({ shape: 'new', props: { x: 5 } });
    const next = applyRustPositionEdits(latest, edits);
    expect(next.root.drawing[0]).toEqual(latest.root.drawing[0]);
    expect(next.root.frames[0].overrides[0]).toEqual(latest.root.frames[0].overrides[0]);
    expect(next.root.frames[0].overrides[1].props.x).toBe(43);
    expect(next.root.drawing[2].props.y).toBe(58);
    latest.root.drawing[2].parent = undefined;
    expect(() => applyRustPositionEdits(latest, edits)).toThrow('структура фигуры');
  });

  it('оставляет параллельные правки и не воскрешает удалённую фигуру', async () => {
    const edits = await editsFromDocument();
    const latest = structuredClone(scene);
    latest.root.drawing[1].props.color = '#aaddff';
    expect(applyRustPositionEdits(latest, edits).root.drawing[1].props.color).toBe('#aaddff');
    latest.root.drawing.pop();
    expect(() => applyRustPositionEdits(latest, edits)).toThrow('нет изменённой фигуры');
  });
});

describe('сохранение через BFF', () => {
  const mockGateway = () => {
    vi.stubEnv('RUST_GATEWAY_URL', 'https://rust.test');
    const fetchGateway = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchGateway);
    return fetchGateway;
  };
  const save = (extra: Record<string, string> = {}) =>
    PUT(
      new NextRequest('https://frontend.test/api/editor/scene/70?project_id=7', {
        method: 'PUT',
        body: JSON.stringify(doc),
        headers: {
          'Content-Type': 'application/json',
          Cookie: 'rust_access_token=opaque',
          ...extra,
        },
      }),
      { params: Promise.resolve({ id: '70' }) },
    );

  it('передаёт конверт и версию в PUT Rust gateway и возвращает его документ', async () => {
    const fetchGateway = mockGateway();
    const saved = { document: scene, version, unchanged: false };
    fetchGateway
      .mockResolvedValueOnce(Response.json({ items: [{ id: 70 }] }))
      .mockResolvedValueOnce(Response.json(saved));
    const response = await save();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(saved);
    expect(fetchGateway.mock.calls[1]).toEqual([
      'https://rust.test/api/v1/editor/scenes/70',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify(doc) }),
    ]);
  });

  it('не передаёт неизвестный проект, запрос другого origin и слишком большое тело', async () => {
    const fetchGateway = mockGateway();
    expect((await save({ Origin: 'https://elsewhere.test' })).status).toBe(403);
    const tooLarge = await save({ 'Content-Length': '16777217' });
    expect(tooLarge.status).toBe(413);
    expect(await tooLarge.json()).toMatchObject({
      code: 'payload_too_large',
      limitBytes: 16777216,
    });
    expect(fetchGateway).not.toHaveBeenCalled();
    fetchGateway.mockResolvedValueOnce(Response.json({ items: [] }));
    expect((await save()).status).toBe(404);
    expect(fetchGateway).toHaveBeenCalledTimes(1);
  });

  it('сохраняет отказ Rust gateway с конфликтом версий', async () => {
    const fetchGateway = mockGateway();
    const conflict = { code: 'version_mismatch', baseVersion: 6, currentVersion: 7 };
    fetchGateway
      .mockResolvedValueOnce(Response.json({ items: [{ id: 70 }] }))
      .mockResolvedValueOnce(
        Response.json(conflict, {
          status: 409,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
      );
    const response = await save();
    expect(response.status).toBe(409);
    expect(response.headers.get('Content-Type')).toBe('application/problem+json');
    expect(await response.json()).toEqual(conflict);
  });
});

it('разбирает успешное слияние Rust и использует версию из ответа', async () => {
  const fetchApi = vi.fn().mockResolvedValueOnce(
    Response.json({
      document: scene,
      version,
      unchanged: false,
      merge: { baseVersion: 6, mergedWithVersion: 7, changes: [] },
    }),
  );
  vi.stubGlobal('fetch', fetchApi);
  const result = await requestSaveRustScene(70, 7, doc);
  expect(result).toMatchObject({
    entry: { version: 7, scene: { rustDocument: scene } },
    merged: true,
  });
});

it('сохраняет адреса заголовка, узла и вложенных сущностей Rust 1.24 в отчёте слияния', async () => {
  const changes: MergeReport['changes'] = [
    { entity: 'document', label: 'Схема', change: 'modified', items: [] },
    { entity: 'component', label: 'Насос', change: 'added', node: 'pump', items: [] },
    {
      entity: 'override',
      label: 'Насос / Стоп',
      change: 'deleted',
      node: 'pump',
      items: [
        { list: 'frames', key: 'stop' },
        { list: 'overrides', key: 'shape' },
      ],
    },
  ];
  const invalid = {
    ...changes[2],
    items: [{ list: 'frames' }, { list: 'overrides', key: 'shape' }],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(
      Response.json({
        version,
        document: scene,
        merge: { baseVersion: 6, mergedWithVersion: 7, changes: [...changes, invalid] },
      }),
    ),
  );
  const result = await requestSaveRustScene(70, 7, doc);
  expect(result).toMatchObject({ entry: { scene: { rustMerge: { changes } } } });
});

describe('настройки проекта Rust', () => {
  const url = 'https://front.test/api/editor/projects/7/settings';
  const context = { params: Promise.resolve({ projectId: '7' }) };
  const document = { v: 1, internalTags: [], addressPrefix: 'BN1.CIP' };
  const body = { document, basedOnVersion: 3, saveKind: 'manual' };
  const request = (method: string) =>
    new NextRequest(url, {
      method,
      headers: { cookie: 'rust_access_token=access', 'Content-Type': 'application/json' },
      ...(method === 'PUT' && { body: JSON.stringify(body) }),
    });

  it('читает и сохраняет версионируемый документ через Rust gateway', async () => {
    vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json({ document, version: { versionNo: 3 } }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await (await getSettings(request('GET'), context)).json()).toMatchObject({ document });
    expect((await putSettings(request('PUT'), context)).status).toBe(200);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://gateway.test/api/v1/editor/projects/7/settings',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify(body) }),
    );
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('Authorization')).toBe(
      'Bearer access',
    );
  });
  it('при конфликте не повторяет запись поверх новой версии', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ code: 'version_mismatch' }, { status: 409 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(saveRustSettings(7, document, 3)).rejects.toThrow('Настройки изменились');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual(body);
  });
});
