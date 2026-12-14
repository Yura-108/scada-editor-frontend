import { NextRequest } from 'next/server';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { GET as scene } from '@/app/api/runtime/rust/projects/[projectId]/scene/route';
import { GET as scenes } from '@/app/api/runtime/rust/projects/[projectId]/scenes/route';
import { POST as open } from '@/app/api/runtime/rust/projects/[projectId]/sessions/route';
import { DELETE as close } from '@/app/api/runtime/rust/sessions/[sessionId]/route';
import { monitorScene, monitorScenes, openMonitorSession } from '@/modules/monitor/api/rustMonitor';
import { renderMonitorDrawing } from '@/core/scene/serialization/renderRustScene';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';

const sessionId = 'zone_2.3f2a9c4e-7b1d-4e8a-9c6f-0a2b4d6e8f10';
const ctx = { params: Promise.resolve({ projectId: '8', sessionId }) };
const id = '7?танк=TANK/1&тип=А+Б';
const http = vi.fn<typeof fetch>();
const request = (method = 'GET', query = '', origin = 'https://front.test') =>
  new NextRequest('https://front.test/api/runtime/rust/' + query, {
    method,
    headers: { cookie: 'rust_access_token=opaque', origin },
  });
beforeEach(() => {
  vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
  http.mockReset();
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('передаёт экземпляр схемы одним параметром и сохраняет номер выпуска', async () => {
  const query = new URLSearchParams({ sceneId: id });
  http.mockResolvedValueOnce(Response.json({ id }, { headers: { 'X-Release-Version': '4' } }));
  const response = await scene(request('GET', '?' + query + '&ignored=1'), ctx);
  expect(http.mock.calls[0][0]).toBe(
    'https://gateway.test/api/v1/runtime/projects/8/scene?' + query,
  );
  expect(response.headers.get('X-Release-Version')).toBe('4');
  expect(new Headers(http.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer opaque');
});
it('запрещает повторный параметр, подмену сеанса и чужой origin', async () => {
  expect((await scene(request('GET', '?sceneId=a&sceneId=b'), ctx)).status).toBe(400);
  expect(
    (await close(request('DELETE'), { params: Promise.resolve({ sessionId: '../foo' }) })).status,
  ).toBe(400);
  expect((await open(request('POST', '', 'https://evil.test'), ctx)).status).toBe(403);
  expect(http).not.toHaveBeenCalled();
});
it('открывает и закрывает сеанс и передаёт ограничение частоты', async () => {
  http
    .mockResolvedValueOnce(Response.json({}, { status: 429, headers: { 'Retry-After': '5' } }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  expect((await open(request('POST'), ctx)).headers.get('Retry-After')).toBe('5');
  expect((await close(request('DELETE'), ctx)).status).toBe(204);
  expect(http.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
    ['https://gateway.test/api/v1/runtime/projects/8/sessions', 'POST'],
    ['https://gateway.test/api/v1/runtime/sessions/' + sessionId, 'DELETE'],
  ]);
});
it('не смешивает выпуск и схему другого экземпляра', async () => {
  const headers = { 'X-Release-Version': '4' };
  http.mockResolvedValueOnce(
    Response.json(
      { releaseNo: 4, scenes: [{ id, scene: 7, name: 'Танк', args: {} }] },
      { headers },
    ),
  );
  const result = await scenes(request(), ctx);
  http
    .mockResolvedValueOnce(result.clone())
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce(Response.json({ id: '7', canvas: { w: 100, h: 100 } }, { headers }));
  expect((await monitorScenes(8, 4))[0].id).toBe(id);
  await expect(monitorScenes(8, 5)).rejects.toThrow('Выпуск изменился');
  await expect(monitorScene(8, 4, id)).rejects.toThrow('Некорректная схема');
});
it('сохраняет причину 409 от runtime через BFF', async () => {
  const detail = 'Проект 8 не назначен ни одному экземпляру runtime';
  http.mockResolvedValueOnce(
    Response.json(
      { code: 'conflict', type: 'urn:scada:problem:conflict', detail },
      { status: 409, headers: { 'content-type': 'application/problem+json' } },
    ),
  );
  http.mockResolvedValueOnce(await open(request('POST'), ctx));
  await expect(openMonitorSession(8)).rejects.toMatchObject({ status: 409, message: detail });
});
it('проверяет путь перед получением билета', async () => {
  http.mockResolvedValueOnce(Response.json({ sessionId, wsPath: '//other.test/ws', releaseNo: 4 }));
  await expect(openMonitorSession(8)).rejects.toThrow('Некорректный сеанс');
});
it('различает ноль, false, отсутствие и плохое качество без подстановки начального значения', () => {
  const node: MonitorComponent = {
    id: '8/root',
    name: 'test',
    key: 'root',
    place: { x: 0, y: 0, w: 100, h: 100 },
    properties: [{ key: 'a', name: 'ST', path: 'x', valueType: 'int' }],
    internalTags: [{ key: 'b', name: 'ON', path: 'y', valueType: 'bool' }],
    actions: [],
    bindings: [],
    reads: [],
    gestures: [],
    children: [],
    frames: [],
    drawing: [
      { key: 'text', kind: 'text', props: { text: '{ST}, {ON}' } },
      { key: 'level', kind: 'progressBar', props: { source: 'ST', value: 88 } },
      { key: 'power', kind: 'checkbox', props: { source: 'ON' } },
      {
        key: 'table',
        kind: 'table',
        props: { cells: [{ row: 0, col: 0, source: { field: 'value', property: 'ST' } }] },
      },
    ],
  };
  const live = renderMonitorDrawing(
    node,
    new Map([
      ['x', { path: 'x', value: 0, quality: 'good' }],
      ['y', { path: 'y', value: false, quality: 'good', internal: true }],
    ]),
  );
  expect(live[0]).toMatchObject({ text: '0, false' });
  expect(live[1]).toMatchObject({ value: 0 });
  expect(live[2]).toMatchObject({ checked: false });
  expect(live[3]).toMatchObject({ cells: { '0_0': { value: '0' } } });
  const stale = renderMonitorDrawing(
    node,
    new Map([['x', { path: 'x', value: 88, quality: 'bad' }]]),
  );
  expect(stale[1]).toMatchObject({ type: 'text', text: '—' });
  expect(stale[0]).toMatchObject({ text: '—, —' });
});
