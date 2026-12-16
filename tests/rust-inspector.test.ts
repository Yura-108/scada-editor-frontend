import { NextRequest } from 'next/server';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { GET as objects } from '@/app/api/runtime/rust/projects/[projectId]/objects/route';
import { GET as values } from '@/app/api/runtime/rust/projects/[projectId]/values/route';
import { GET as component } from '@/app/api/runtime/rust/projects/[projectId]/component-values/route';
import { inspectObjects, inspectValues, inspectorRows } from '@/modules/monitor/api/rustInspector';

const api = vi.fn<typeof fetch>();
const ctx = { params: Promise.resolve({ projectId: '8' }) };
const headers = { 'X-Release-Version': '4' };
const req = (query = '') =>
  new NextRequest('https://ui.test/api/runtime/rust/projects/8/objects' + query, {
    headers: { cookie: 'rust_access_token=opaque' },
  });
const id = '7?танк=А+Б&тип=1/уровень';
const tag = { path: 'BN1.T1', name: 'ST', internal: false, valueType: 'int' };
const object = {
  id,
  scene: '7',
  sceneName: 'Линия',
  name: 'Бак',
  tags: [tag, { ...tag, path: 'x', internal: true }, { ...tag, path: 'y' }],
};
const body = { releaseNo: 4, objects: [object] };
beforeEach(() => {
  vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
  vi.stubGlobal('fetch', api.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  ['objects', objects],
  ['values', values],
] as const)('проксирует %s только в выбранный проект', async (path, route) => {
  api.mockResolvedValueOnce(Response.json(body, { headers }));
  const result = await route(req('?ignored=1'), ctx);
  expect(api.mock.calls[0][0]).toBe('https://gateway.test/api/v1/runtime/projects/8/' + path);
  expect(result.headers.get('X-Release-Version')).toBe('4');
  expect(result.headers.get('Cache-Control')).toBe('no-store');
  expect(new Headers(api.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer opaque');
});
it('сохраняет ID экземпляра с параметрами как один componentId', async () => {
  const q = '?' + new URLSearchParams({ componentId: id });
  api.mockResolvedValueOnce(Response.json({ releaseNo: 4, values: [] }));
  const response = await component(req(q + '&other=1'), ctx);
  expect(api.mock.calls[0][0]).toBe(
    'https://gateway.test/api/v1/runtime/projects/8/component-values' + q,
  );
  api.mockResolvedValueOnce(response);
  await inspectValues(8, 4, id);
  expect(api.mock.calls[1][0]).toBe('/api/runtime/rust/projects/8/component-values' + q);
});
it.each(['', '?componentId=', '?componentId=a&componentId=b'])(
  'отклоняет неверный componentId %s',
  async (q) => {
    expect((await component(req(q), ctx)).status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  },
);
it('отклоняет неверный проект и не работает в Java', async () => {
  expect((await objects(req(), { params: Promise.resolve({ projectId: '0' }) })).status).toBe(400);
  vi.stubEnv('RUST_GATEWAY_URL', '');
  expect((await values(req(), ctx)).status).toBe(404);
  expect(api).not.toHaveBeenCalled();
});
it('проверяет номер выпуска в заголовке объектов и телах обоих запросов', async () => {
  api
    .mockResolvedValueOnce(Response.json(body))
    .mockResolvedValueOnce(Response.json({ ...body, releaseNo: 3 }, { headers }))
    .mockResolvedValueOnce(Response.json({ releaseNo: 5, values: [] }))
    .mockResolvedValueOnce(
      Response.json({ releaseNo: 4, values: [] }, { headers: { 'X-Release-Version': '3' } }),
    );
  await expect(inspectObjects(8, 4)).rejects.toThrow('Выпуск');
  await expect(inspectObjects(8, 4)).rejects.toThrow('выпуск');
  await expect(inspectValues(8, 4)).rejects.toThrow('Выпуск');
  await expect(inspectValues(8, 4, id)).rejects.toThrow('Выпуск');
});
it('сопоставляет по пути, различает ноль, false, bad и отсутствующие показания', async () => {
  const readings = [
    { path: 'x', value: false, quality: 'good' },
    { path: 'BN1.T1', value: 0, quality: 'good', ts: '2026-12-08T09:40:00.000Z' },
    { path: 'z', value: null, quality: 'bad' },
  ];
  api
    .mockResolvedValueOnce(Response.json(body, { headers }))
    .mockResolvedValueOnce(Response.json({ releaseNo: 4, values: readings }));
  const [obj] = await inspectObjects(8, 4);
  const data = await inspectValues(8, 4);
  expect(inspectorRows(data, obj).map((r) => r.reading?.value)).toEqual([0, false, undefined]);
  expect(inspectorRows(data).map((r) => r.reading)).toEqual(readings);
});
it('не подменяет ошибку пустым массивом', async () => {
  api
    .mockResolvedValueOnce(Response.json({ releaseNo: 4, values: [{ quality: 'unknown' }] }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(inspectValues(8, 4)).rejects.toThrow('Некорректный');
  await expect(inspectValues(8, 4, id)).rejects.toThrow('Компонент');
  await expect(inspectValues(8, 4)).rejects.toThrow('Проект');
});
