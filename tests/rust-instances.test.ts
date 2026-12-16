import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as routes from '@/app/api/runtime/instances/[[...path]]/route';
import { parseForm } from '@/modules/admin/ui/RuntimeForm';
import { listInstances, applyChange } from '@/modules/admin/api/instances';

const fetchApi = vi.fn<typeof fetch>();
const url = 'https://gateway.test';
const cookie = 'rust_access_token=opaque';
const data = { id: 'line_1', baseUrl: 'https://runtime.example.org:8000', dbRole: 'role' };
const instance = { ...data, alive: true, projects: [], topics: [], leases: [] };
const topic = { commandsTopic: 'cmd', resultsTopic: 'result', pathPrefixes: ['BN1'] };
beforeEach(() => {
  vi.stubGlobal('fetch', fetchApi.mockReset());
  vi.stubEnv('RUST_GATEWAY_URL', url);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function call(
  method: keyof typeof routes,
  path = '',
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const request = new NextRequest('https://ui.test/api/runtime/instances' + path, {
    method,
    headers: { cookie, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return routes[method](request, {
    params: Promise.resolve({ path: path ? path.slice(1).split('/') : undefined }),
  });
}
it.each([
  ['GET', '', undefined, 200],
  ['POST', '', data, 201],
  ['PUT', '/line_1', { baseUrl: data.baseUrl, dbRole: 'role' }, 200],
  ['DELETE', '/line_1', undefined, 204],
  ['PUT', '/line_1/topics/scada.tags', topic, 200],
  ['DELETE', '/line_1/topics/scada.tags', undefined, 204],
  ['PUT', '/line_1/projects/9', undefined, 204],
  ['DELETE', '/line_1/projects/9', undefined, 204],
] as const)('передаёт %s %s в Rust gateway', async (method, path, body, status) => {
  fetchApi.mockResolvedValueOnce(
    status === 204
      ? new Response(null, { status })
      : Response.json({ instances: [instance] }, { status }),
  );
  const response = await call(method, path, body);
  expect(response.status).toBe(status);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  const [endpoint, init] = fetchApi.mock.calls[0];
  expect(endpoint).toBe(url + '/api/v1/runtime/instances' + path);
  expect(init?.method).toBe(method);
  expect(init?.body).toBe(JSON.stringify(body));
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer opaque');
});
it('ограничивает операции и проверяет источник и сеанс', async () => {
  expect((await call('POST', '', data, { origin: 'https://other.test' })).status).toBe(403);
  expect((await call('GET', '', undefined, { cookie: 'access_token=java' })).status).toBe(401);
  expect((await call('PUT', '/one/topics/..', topic)).status).toBe(400);
  expect((await call('DELETE', '/one/projects/0')).status).toBe(400);
  expect((await call('POST', '/one', data)).status).toBe(400);
  expect((await call('PUT', '/one', data, { 'content-type': 'text/plain' })).status).toBe(415);
  vi.stubEnv('RUST_GATEWAY_URL', '');
  expect((await call('GET')).status).toBe(404);
  expect(fetchApi).not.toHaveBeenCalled();
});
it.each([400, 403, 409])('передаёт подробности отказа %i без потерь', async (status) => {
  const body = { status, detail: 'Причина отказа' };
  fetchApi.mockResolvedValueOnce(
    Response.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } }),
  );
  const response = await call('PUT', '/one/projects/2');
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual(body);
});
it('показывает пути, не покрытые топиками', async () => {
  fetchApi.mockResolvedValueOnce(
    Response.json({ code: 'paths_uncovered', uncoveredPaths: ['BN1.Тег'] }, { status: 409 }),
  );
  await expect(
    applyChange({ kind: 'project', id: 'one', project: 2, assign: true }),
  ).rejects.toMatchObject({ paths: ['BN1.Тег'] });
});
it('различает пустой и повреждённый реестр', async () => {
  fetchApi
    .mockResolvedValueOnce(Response.json({ instances: [] }))
    .mockResolvedValueOnce(Response.json({ instances: [{}] }));
  expect(await listInstances()).toEqual([]);
  await expect(listInstances()).rejects.toThrow('Некорректный реестр');
});
it('отправляет неизменяемый ID только при создании и запрещает путь в адресе', () => {
  const form = new FormData();
  form.set('url', data.baseUrl);
  form.set('id', data.id);
  form.set('role', data.dbRole);
  expect(parseForm({ kind: 'create' }, form)).toEqual({ kind: 'create', data });
  expect(parseForm({ kind: 'edit', instance }, form)).toEqual({
    kind: 'edit',
    id: data.id,
    data: { baseUrl: data.baseUrl, dbRole: data.dbRole },
  });
  form.set('url', data.baseUrl + '/api');
  expect(() => parseForm({ kind: 'create' }, form)).toThrow('адрес');
});
it('разбирает префиксы построчно, исключает повторы', () => {
  const form = new FormData();
  form.set('telemetry', 'scada.tags');
  form.set('commands', 'cmd');
  form.set('results', 'result');
  form.set('paths', 'BN1\nBN1');
  expect(() => parseForm({ kind: 'topic', instance }, form)).toThrow('повторов');
  form.set('paths', 'BN1\n');
  expect(parseForm({ kind: 'topic', instance }, form)).toMatchObject({ data: topic });
});
