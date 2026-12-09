import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as projects } from '@/app/api/editor/projects/route';
import { GET as scenes, POST as createScene } from '@/app/api/editor/scene/route';

const gateway = 'https://rust-gateway.test';
const fetchGateway = vi.fn<typeof fetch>();
const ctx = { params: Promise.resolve({}) };
const session = 'rust_access_token=editor-access';

function request(path: string, cookie = session, method = 'GET') {
  return new NextRequest(`https://frontend.test${path}`, { method, headers: { cookie } });
}

beforeEach(() => {
  fetchGateway.mockReset();
  vi.stubGlobal('fetch', fetchGateway);
  vi.stubEnv('RUST_GATEWAY_URL', gateway);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('BFF чтения редактора Rust', () => {
  it('передаёт в шлюз Rust-сессию и сохраняет права проекта из ответа', async () => {
    const body = {
      items: [
        {
          id: 7,
          name: 'Мойка',
          createdAt: '2026-12-08T10:00:00.000Z',
          access: { projectId: 7, view: true, operate: true, edit: false, level: 4 },
        },
      ],
    };
    fetchGateway.mockResolvedValueOnce(Response.json(body));

    const response = await projects(request('/api/editor/projects'), ctx);

    expect(fetchGateway).toHaveBeenCalledExactlyOnceWith(
      `${gateway}/api/v1/editor/projects`,
      expect.objectContaining({ cache: 'no-store', redirect: 'error' }),
    );
    expect(new Headers(fetchGateway.mock.calls[0][1]?.headers).get('Authorization')).toBe(
      'Bearer editor-access',
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual(body);
  });

  it.each(['project_id', 'projectId'])('читает пустой список черновиков по %s', async (key) => {
    fetchGateway.mockResolvedValueOnce(Response.json({ items: [] }));

    const response = await scenes(request(`/api/editor/scene?${key}=7&ignored=1`), ctx);

    expect(fetchGateway.mock.calls.map(([url]) => url)).toEqual([
      `${gateway}/api/v1/editor/projects/7/scenes`,
    ]);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [] });
  });

  it.each(['', '0', '1.5', 'not-an-id', '9007199254740992'])(
    'отклоняет некорректный id проекта %j до обращения к шлюзу',
    async (id) => {
      const response = await scenes(request(`/api/editor/scene?project_id=${id}`), ctx);

      expect(response.status).toBe(400);
      expect(fetchGateway).not.toHaveBeenCalled();
    },
  );

  it('отклоняет чтение списков с одной только Java-сессией', async () => {
    const cookie = 'access_token=java-access';
    expect((await projects(request('/api/editor/projects', cookie), ctx)).status).toBe(401);
    expect((await scenes(request('/api/editor/scene?project_id=7', cookie), ctx)).status).toBe(401);
    expect(fetchGateway).not.toHaveBeenCalled();
  });

  it.each([
    { status: 403, body: { code: 'forbidden', reason: 'no_project_access' } },
    { status: 404, body: { code: 'not_found' } },
    { status: 429, body: { code: 'rate_limited', retryAfterSeconds: 30 } },
  ])('сохраняет статус $status и тело ошибки Rust gateway', async ({ status, body }) => {
    const headers = new Headers({ 'Content-Type': 'application/problem+json' });
    if (status === 429) headers.set('Retry-After', '30');
    fetchGateway.mockResolvedValueOnce(Response.json(body, { status, headers }));

    const response = await scenes(request('/api/editor/scene?project_id=7'), ctx);

    expect(response.status).toBe(status);
    expect(response.headers.get('Content-Type')).toBe('application/problem+json');
    expect(response.headers.get('Retry-After')).toBe(headers.get('Retry-After'));
    expect(await response.json()).toEqual(body);
  });

  it('возвращает 503 при недоступности шлюза и сохраняет сеанс', async () => {
    fetchGateway.mockRejectedValueOnce(new Error('gateway down'));

    const response = await projects(request('/api/editor/projects'), ctx);

    expect(response.status).toBe(503);
    expect(response.headers.has('Set-Cookie')).toBe(false);
  });

  it('обновляет истёкший сеанс и повторяет чтение списка с новым токеном', async () => {
    fetchGateway
      .mockResolvedValueOnce(
        Response.json(
          { code: 'unauthorized', reason: 'token_expired' },
          { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({
          accessToken: 'new-access',
          refreshToken: 'new-refresh',
          expiresIn: 600,
          refreshExpiresIn: 3600,
        }),
      )
      .mockResolvedValueOnce(Response.json({ items: [] }));

    const cookie = `${session}; rust_refresh_token=list-refresh`;
    const response = await projects(request('/api/editor/projects', cookie), ctx);

    expect(fetchGateway.mock.calls.map(([url]) => url)).toEqual([
      `${gateway}/api/v1/editor/projects`,
      `${gateway}/api/v1/auth/refresh`,
      `${gateway}/api/v1/editor/projects`,
    ]);
    expect(new Headers(fetchGateway.mock.calls[2][1]?.headers).get('Authorization')).toBe(
      'Bearer new-access',
    );
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toEqual(
      expect.arrayContaining([expect.stringContaining('rust_access_token=new-access')]),
    );
    expect(await response.json()).toEqual({ items: [] });
  });

  it('оставляет создание сцен выключенным в Rust-режиме', async () => {
    const response = await createScene(request('/api/editor/scene', session, 'POST'), ctx);

    expect(response.status).toBe(501);
    expect(fetchGateway).not.toHaveBeenCalled();
  });
});
