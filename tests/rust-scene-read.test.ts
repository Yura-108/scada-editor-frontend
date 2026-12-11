import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getScene } from '@/app/api/editor/scene/[id]/route';
import { GET as getTemplate } from '@/app/api/editor/rust/templates/[id]/versions/[version]/route';
import { fetchSceneWithVersion, getCachedScene } from '@/core/project';
import { resolveSheet } from '@/core/scene';
import {
  RUST_SCENE_FORMAT,
  SCENE_FORMAT_HEADER,
  SCENE_VERSION_HEADER,
} from '@/shared/api/sceneResponseHeaders';
import type { Component } from '@/shared/contracts/rust/Component';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { TemplateDocument } from '@/shared/contracts/rust/TemplateDocument';
import type { VersionContent } from '@/shared/contracts/rust/VersionContent';

const { cookieStore } = vi.hoisted(() => ({ cookieStore: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: cookieStore }) }));

const gateway = 'https://rust-gateway.test';
const cookie = 'rust_access_token=scene-access';
const http = vi.fn<typeof fetch>();
const at = (pathname: string) =>
  new NextRequest(`https://frontend.test${pathname}`, { headers: { cookie } });
const sceneRoute = (project: number, id = '70') =>
  getScene(at(`/api/editor/scene/${id}?project_id=${project}&with_version=1`), {
    params: Promise.resolve({ id }),
  });

function component(key: string): Component {
  return {
    key,
    name: key,
    place: { x: 0, y: 0, w: 240, h: 120 },
    properties: [],
    internalTags: [],
    links: [],
    actions: [],
    reactions: [],
    bindings: [],
    gestures: [],
    drawing: [],
    frames: [],
    children: [],
  };
}

function version<T>(document: T, versionNo = 5): VersionContent<T> {
  return {
    version: { versionNo, kind: 'manual', author: 'Тест', createdAt: '2026-12-08T10:00:00Z' },
    document,
  };
}

const rustDocument: SceneDocument = {
  v: 1,
  name: 'Мойка',
  params: [],
  canvas: { w: 1600, h: 900, background: '#aec0cc' },
  root: {
    ...component('root'),
    properties: [
      { key: 'p', name: 'LEVEL', tag: { relative: 'LEVEL' }, valueType: 'int', default: 42 },
    ],
    drawing: [
      { key: 'group', kind: 'group', props: { x: 100, y: 50 } },
      {
        key: 'bar',
        kind: 'progressBar',
        parent: 'group',
        props: { x: 120, y: 60, source: 'LEVEL', color: '#222222' },
      },
      { key: 'level', kind: 'text', props: { text: 'Уровень {LEVEL}' } },
    ],
    frames: [
      { key: 'alarm', name: 'Авария', overrides: [{ shape: 'bar', props: { color: '#cc2233' } }] },
    ],
    initialFrame: 'alarm',
    children: [
      {
        instance: {
          key: 'pump',
          template: { id: 8, version: 3 },
          label: 'Насос',
          place: { x: 230, y: 15, w: 480, h: 120, rotation: 30 },
          args: [],
        },
      },
      {
        instance: {
          key: 'pump2',
          template: { id: 8, version: 3 },
          place: { x: 50, y: 15, w: 240, h: 120 },
          args: [],
        },
      },
    ],
  },
};

const template: TemplateDocument = {
  v: 1,
  name: 'Шаблон насоса',
  params: [],
  root: {
    ...component('root'),
    drawing: [{ key: 'body', kind: 'rectangle', props: { w: 240, h: 120 } }],
  },
};
const sceneSummary = { items: [{ id: 70, name: 'Мойка', versionNo: 5 }] };

beforeEach(() => {
  http.mockReset();
  cookieStore.mockReset();
  vi.stubGlobal('fetch', http);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('BFF чтения сцены', () => {
  beforeEach(() => vi.stubEnv('RUST_GATEWAY_URL', gateway));

  it('проверяет проект, передаёт Rust-сессию и сохраняет документ вместе с версией', async () => {
    http
      .mockResolvedValueOnce(Response.json(sceneSummary))
      .mockResolvedValueOnce(Response.json(version(rustDocument)));

    const response = await sceneRoute(7);

    expect(http.mock.calls.map(([url]) => url)).toEqual([
      `${gateway}/api/v1/editor/projects/7/scenes`,
      `${gateway}/api/v1/editor/scenes/70`,
    ]);
    for (const [, init] of http.mock.calls) {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer scene-access');
    }
    expect(response.headers.get(SCENE_FORMAT_HEADER)).toBe(RUST_SCENE_FORMAT);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual(version(rustDocument));
  });

  it('не читает документ, если схема не входит в запрошенный проект', async () => {
    http.mockResolvedValueOnce(Response.json({ items: [] }));

    expect((await sceneRoute(7)).status).toBe(404);
    expect(http).toHaveBeenCalledTimes(1);
  });

  it.each([403, 404])('возвращает ответ %i на чтение документа', async (status) => {
    const problem = {
      code: status === 403 ? 'forbidden' : 'not_found',
      detail: 'Сцена недоступна',
    };
    http
      .mockResolvedValueOnce(Response.json(sceneSummary))
      .mockResolvedValueOnce(
        Response.json(problem, { status, headers: { 'Content-Type': 'application/problem+json' } }),
      );

    const response = await sceneRoute(7);
    expect(response.status).toBe(status);
    expect(response.headers.get('Content-Type')).toBe('application/problem+json');
    expect(await response.json()).toEqual(problem);
  });

  it('читает строго запрошенную версию шаблона', async () => {
    http.mockResolvedValueOnce(Response.json(version(template, 3)));

    const response = await getTemplate(at('/api/editor/rust/templates/8/versions/3'), {
      params: Promise.resolve({ id: '8', version: '3' }),
    });
    expect(response.status).toBe(200);
    expect(http.mock.calls.map(([url]) => url)).toEqual([
      `${gateway}/api/v1/editor/templates/8/versions/3`,
    ]);
  });
});

it('получает исходную версию Java до дерева и оставляет старую форму ответа', async () => {
  vi.stubEnv('RUST_GATEWAY_URL', '');
  const claims = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString(
    'base64url',
  );
  cookieStore.mockImplementation((name: string) =>
    name === 'access_token' ? { value: `test.${claims}.signature` } : undefined,
  );
  const scene = { id: 70, project_id: 7, name: 'Java', children: [] };
  http
    .mockResolvedValueOnce(Response.json([{ version_no: 9 }]))
    .mockResolvedValueOnce(Response.json(scene));

  const response = await sceneRoute(7);

  expect(http.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
    '/api/editor/scenes/70/versions',
    '/api/editor/components/70',
  ]);
  expect(response.headers.get(SCENE_VERSION_HEADER)).toBe('9');
  expect(response.headers.has(SCENE_FORMAT_HEADER)).toBe(false);
  expect(await response.json()).toEqual(scene);
});

describe('загрузка сцены редактором', () => {
  const headers = { [SCENE_FORMAT_HEADER]: RUST_SCENE_FORMAT };

  it('строит элементы, применяет начальный кадр и загружает закреплённый шаблон один раз', async () => {
    http
      .mockResolvedValueOnce(Response.json(version(rustDocument), { headers }))
      .mockResolvedValueOnce(Response.json(version(template, 3)));

    const entry = await fetchSceneWithVersion(7, 70);
    const elements = entry.elements ?? [];

    expect(entry.version).toBe(5);
    expect(entry.scene).toMatchObject({ id: 70, project_id: 7, name: 'Мойка', backend: 'rust' });
    expect(resolveSheet(elements)).toEqual({ w: 1600, h: 900, background: '#aec0cc' });
    expect(elements.find((el) => el.type === 'progress_bar')).toMatchObject({
      x: 20,
      y: 10,
      value: 42,
      color: '#cc2233',
      parentKey: 'rust:70/root/root/drawing/group',
    });
    expect(elements.find((el) => el.type === 'text')).toMatchObject({ text: 'Уровень 42' });
    expect(elements.find((el) => el.label === 'Насос')).toMatchObject({
      x: 230,
      y: 15,
      groupTransform: { rotation: 30, scaleX: 2, scaleY: 1 },
    });
    expect(new Set(elements.map((el) => el.key)).size).toBe(elements.length);
    expect(http.mock.calls.map(([url]) => url)).toEqual([
      '/api/editor/scene/70?project_id=7&with_version=1',
      '/api/editor/rust/templates/8/versions/3',
    ]);

    elements[0].visible = true;
    expect(getCachedScene(7, 70)?.elements?.[0].visible).toBe(false);
  });

  it('не кладёт документ в кэш, если шлюз вернул другой выпуск шаблона', async () => {
    http
      .mockResolvedValueOnce(Response.json(version(rustDocument), { headers }))
      .mockResolvedValueOnce(Response.json(version(template, 4)));

    await expect(fetchSceneWithVersion(7, 71)).rejects.toThrow('другую версию шаблона');
    expect(getCachedScene(7, 71)).toBeNull();
  });

  it('сохраняет поведение выпуска Java и номер из заголовка', async () => {
    const scene = { id: 72, project_id: 7, name: 'Выпуск', children: [] };
    http.mockResolvedValueOnce(Response.json(scene, { headers: { 'X-Release-Version': '3' } }));

    await expect(fetchSceneWithVersion(7, 72, { source: 'release' })).resolves.toEqual({
      scene,
      version: null,
      releaseVersion: 3,
    });
    expect(http.mock.calls.map(([url]) => url)).toEqual(['/api/runtime/projects/7/scenes/72']);
  });
});
