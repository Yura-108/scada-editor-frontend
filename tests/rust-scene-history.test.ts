import { GET as atRoute } from '@/app/api/editor/history/[docType]/[id]/at/route';
import { POST as restoreRoute } from '@/app/api/editor/history/[docType]/[id]/restore/[versionNo]/route';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as listRoute } from '@/app/api/editor/history/[docType]/[id]/versions/route';
import { GET as versionRoute } from '@/app/api/editor/history/[docType]/[id]/versions/[versionNo]/route';
import { getCachedScene, readRustScene } from '@/core/project';
import { editorSession } from '@/modules/editor/model/editorSession';
import { hasUnsavedWork } from '@/modules/editor/model/editorStoreInternals';
import { useEditorStore } from '@/modules/editor/model/editorStore';
import { saveRustDraft, setRustShapePosition } from '@/modules/editor/model/saveRustDraft';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { VersionInfo } from '@/shared/contracts/rust/VersionInfo';

vi.mock('@/shared/ui/dialog/confirmModal', () => ({ confirmModal: vi.fn() }));

const gateway = 'https://rust-gateway.test';
const path = '/api/editor/history/scenes/70/versions';
const fetchMock = vi.fn<typeof fetch>();
const at = (route: string) =>
  new NextRequest(`https://frontend.test${route}`, {
    headers: { cookie: 'rust_access_token=test-access' },
  });
const context = (versionNo?: string) => ({
  params: Promise.resolve({ docType: 'scenes', id: '70', ...(versionNo && { versionNo }) }),
});
const info = (versionNo: number, kind: VersionInfo['kind'] = 'manual'): VersionInfo => ({
  versionNo,
  kind,
  author: 'Инженер',
  createdAt: '2026-12-11T12:00:00Z',
});
const draft: SceneDocument = {
  v: 1,
  name: 'Черновик',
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
    drawing: [{ key: 'rect', kind: 'rectangle', props: { x: 10, y: 20, w: 100, h: 40 } }],
    frames: [],
    children: [],
  },
};

function documentAt(versionNo: number, x: number) {
  const document = structuredClone(draft);
  document.root.drawing[0].props.x = x;
  return { version: info(versionNo), document };
}

async function openDraft() {
  const entry = await readRustScene(documentAt(7, 70), 7, 70);
  editorSession.savedElementsSnapshot = entry.elements;
  useEditorStore.setState({
    scene: {
      id: 70,
      name: draft.name,
      project_id: 7,
      backend: 'rust',
      rustDocument: draft,
      type: 'scene',
      parent_key: null,
      image: null,
      children: [],
      version: 7,
    },
    currentProject: { id: 7, name: 'Проект' },
    sceneSource: 'draft',
    sceneVersion: 7,
    elements: entry.elements,
  });
  return entry.elements;
}

beforeEach(() => {
  vi.stubEnv('RUST_GATEWAY_URL', gateway);
  fetchMock.mockReset();
  vi.mocked(confirmModal).mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  useEditorStore.getState().exitVersionPreview();
  useEditorStore.setState(useEditorStore.getInitialState(), true);
  editorSession.savedElementsSnapshot = null;
  useEditorStore.temporal.getState().clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('BFF истории сцен Rust', () => {
  it('передаёт виды версий и числовой курсор, проверив проект сцены', async () => {
    const page = { items: [info(5), info(4, 'autosave')], nextBeforeVersion: 4 };
    fetchMock
      .mockResolvedValueOnce(Response.json({ items: [{ id: 70 }] }))
      .mockResolvedValueOnce(Response.json(page));
    const response = await listRoute(
      at(`${path}?project_id=7&kind=manual&kind=autosave&limit=2&beforeVersion=6&ignored=1`),
      context(),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(page);
    const [membershipUrl, listUrl] = fetchMock.mock.calls.map(([url]) => new URL(String(url)));
    expect(membershipUrl.href).toBe(`${gateway}/api/v1/editor/projects/7/scenes`);
    expect(listUrl.pathname).toBe('/api/v1/editor/scenes/70/versions');
    expect(listUrl.searchParams.getAll('kind')).toEqual(['manual', 'autosave']);
    expect(listUrl.searchParams.get('beforeVersion')).toBe('6');
    expect(listUrl.searchParams.get('limit')).toBe('2');
    expect(listUrl.searchParams.has('project_id')).toBe(false);
    expect(listUrl.searchParams.has('ignored')).toBe(false);
  });

  it('проксирует чтение выбранной версии и сохраняет ответ 404 шлюза', async () => {
    const problem = { code: 'not_found', detail: 'Версии больше нет' };
    fetchMock.mockResolvedValueOnce(Response.json({ items: [{ id: 70 }] })).mockResolvedValueOnce(
      Response.json(problem, {
        status: 404,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
    );
    const response = await versionRoute(at(`${path}/8?project_id=7`), context('8'));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(problem);
    expect(fetchMock.mock.calls[1][0]).toBe(`${gateway}/api/v1/editor/scenes/70/versions/8`);
    expect(fetchMock.mock.calls[1][1]?.method).toBeUndefined();
  });

  it('не запрашивает историю для сцены из другого проекта или неверного номера версии', async () => {
    expect((await versionRoute(at(`${path}/0?project_id=7`), context('0'))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(Response.json({ items: [{ id: 99 }] }));
    expect((await listRoute(at(`${path}?project_id=7`), context())).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('История в редакторе', () => {
  it('показывает все виды и использует курсор Rust до последней страницы', async () => {
    await openDraft();
    const store = useEditorStore.getState();
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          items: [{ ...info(5, 'system'), comment: 'Автопривязка' }, info(4, 'autosave')],
          nextBeforeVersion: 4,
        }),
      )
      .mockResolvedValueOnce(Response.json({ items: [info(3, 'restore'), info(2)] }));
    await store.loadVersions({ kinds: ['SYSTEM', 'AUTOSAVE', 'RESTORE', 'MANUAL'], limit: 2 });
    expect(useEditorStore.getState().versionsExhausted).toBe(false);
    await store.loadVersions({ append: true, limit: 2 });
    expect(String(fetchMock.mock.calls[1][0])).toContain('beforeVersion=4');
    expect(String(fetchMock.mock.calls[1][0])).toContain('kind=system');
    expect(useEditorStore.getState().versions[0].comment).toBe('Автопривязка');
    expect(useEditorStore.getState().versions.map((v) => v.kind)).toEqual([
      'SYSTEM',
      'AUTOSAVE',
      'RESTORE',
      'MANUAL',
    ]);
    expect(useEditorStore.getState().versionsExhausted).toBe(true);
  });

  it('сохраняет правки черновика и базовую версию при просмотре нескольких снимков', async () => {
    const saved = await openDraft();
    const live = saved.map((el) => (el.rustShape ? { ...el, x: 72 } : el));
    useEditorStore.setState({ elements: live });
    const store = useEditorStore.getState();
    fetchMock
      .mockResolvedValueOnce(Response.json(documentAt(3, 30)))
      .mockResolvedValueOnce(Response.json(documentAt(2, 20)));

    await store.previewVersion(3);
    await store.previewVersionAt('2026-12-11T12:30:00Z');
    expect(
      new URL(String(fetchMock.mock.calls[1][0]), 'https://frontend.test').searchParams.get('time'),
    ).toBe('2026-12-11T12:30:00Z');
    const preview = useEditorStore.getState();
    expect(preview.versionPreview).toMatchObject({ versionNo: 2, userName: 'Инженер' });
    expect(preview.sceneVersion).toBe(7);
    expect(preview.elements.find((el) => el.rustShape)?.x).toBe(20);
    expect(hasUnsavedWork()).toBe(true);
    expect(getCachedScene(7, 70)).toBeNull();
    setRustShapePosition(preview.elements.find((el) => el.rustShape)!.key, 'x', 55);
    expect(await saveRustDraft()).toBe(false);
    expect(await store.restoreVersion(2)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(useEditorStore.getState().elements).toBe(preview.elements);

    store.exitVersionPreview();
    expect(useEditorStore.getState().elements).toBe(live);
    expect(useEditorStore.getState().isDirty).toBe(true);
    expect(editorSession.savedElementsSnapshot).toBe(saved);
  });

  it('не применяет запоздалый снимок после выхода из просмотра или переключения схемы', async () => {
    const live = await openDraft();
    const store = useEditorStore.getState();
    fetchMock.mockResolvedValueOnce(Response.json(documentAt(3, 30)));
    await store.previewVersion(3);

    const waiting = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(waiting.promise);
    const pending = store.previewVersion(2);
    store.exitVersionPreview();
    waiting.resolve(Response.json(documentAt(2, 20)));
    await pending;
    expect(useEditorStore.getState().elements).toBe(live);
    expect(useEditorStore.getState().versionPreview).toBeNull();

    const onPreviousScene = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(onPreviousScene.promise);
    const pendingOnPreviousScene = store.previewVersion(2);
    useEditorStore.setState({ scene: { ...store.scene!, id: 71 } });
    onPreviousScene.resolve(Response.json(documentAt(2, 20)));
    await pendingOnPreviousScene;
    expect(useEditorStore.getState().versionPreview).toBeNull();
  });
});

describe('просмотр на дату и восстановление Rust', () => {
  it('проксирует дату с поясом и сохраняет 404 до первой версии', async () => {
    const endpoint = '/api/editor/history/scenes/70/at?project_id=7&time=';
    expect((await atRoute(at(endpoint + '2026-12-10T12:00:00'), context())).status).toBe(400);
    fetchMock
      .mockResolvedValueOnce(Response.json({ items: [{ id: 70 }] }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    const time = '2026-12-10T12:00:00+03:00';
    expect((await atRoute(at(endpoint + encodeURIComponent(time)), context())).status).toBe(404);
    const url = new URL(String(fetchMock.mock.calls[1][0]));
    expect(url.pathname).toBe('/api/v1/editor/scenes/70/at');
    expect(url.searchParams.get('time')).toBe(time);
  });
  it('принимает восстановление только с того же сайта и проверяет принадлежность сцены', async () => {
    const url = 'https://frontend.test/api/editor/history/scenes/70/restore/3?project_id=7';
    const request = (origin: string) =>
      new NextRequest(url, {
        method: 'POST',
        headers: { origin, cookie: 'rust_access_token=test-access' },
      });
    expect((await restoreRoute(request('https://another.test'), context('3'))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock
      .mockResolvedValueOnce(Response.json({ items: [{ id: 70 }] }))
      .mockResolvedValueOnce(Response.json(documentAt(8, 30)));
    expect((await restoreRoute(request('https://frontend.test'), context('3'))).status).toBe(200);
    expect(fetchMock.mock.calls[1]).toEqual([
      `${gateway}/api/v1/editor/scenes/70/versions/3/restore`,
      expect.objectContaining({ method: 'POST', body: undefined }),
    ]);
  });
  it('после отказа сохраняет правки в просмотре, после восстановления открывает новую версию', async () => {
    const saved = await openDraft();
    const live = saved.map((el) => (el.rustShape ? { ...el, x: 72 } : el));
    useEditorStore.setState({
      elements: live,
      currentProject: {
        id: 7,
        name: 'Проект',
        access: { edit: true, view: true, operate: false, level: 1 },
      },
    });
    const store = useEditorStore.getState();
    fetchMock.mockResolvedValueOnce(Response.json(documentAt(3, 30)));
    await store.previewVersion(3);
    vi.mocked(confirmModal).mockResolvedValue(true);
    fetchMock.mockResolvedValueOnce(Response.json({ message: 'Нет доступа' }, { status: 403 }));
    expect(await store.restoreVersion(3)).toBe(false);
    expect(useEditorStore.getState().versionPreview?.versionNo).toBe(3);
    expect(hasUnsavedWork()).toBe(true);
    const version = { ...info(8, 'restore'), restoredFrom: 3 };
    fetchMock
      .mockResolvedValueOnce(Response.json({ ...documentAt(8, 30), version }))
      .mockResolvedValueOnce(Response.json({ items: [version] }));
    expect(await store.restoreVersion(3)).toBe(true);
    const restored = useEditorStore.getState();
    expect(restored.versionPreview).toBeNull();
    expect(restored.sceneVersion).toBe(8);
    expect(restored.elements.find((el) => el.rustShape)?.x).toBe(30);
    expect(hasUnsavedWork()).toBe(false);
    expect(editorSession.versionPreviewStash).toBeNull();
    expect(useEditorStore.temporal.getState().pastStates).toHaveLength(0);
    await vi.waitFor(() => expect(useEditorStore.getState().versions[0]?.restored_from).toBe(3));
  });
});
