import { NextRequest } from 'next/server';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { POST } from '@/app/api/runtime/rust/projects/[projectId]/archive/replay/route';
import { replayReader, replayFrame } from '@/modules/monitor/model/rustReplay';
import { replayPage } from '@/modules/monitor/api/rustReplay';
import { replayScenes } from '@/modules/monitor/api/rustMonitor';
const http = vi.fn<typeof fetch>();
const ctx = { params: Promise.resolve({ projectId: '7' }) };
const stamp = (ms: number) => new Date(ms).toISOString();
const body = { tags: ['A', 'B'], from: stamp(1000), to: stamp(3000) };
const req = (data: unknown, origin = 'https://front.test') =>
  new NextRequest('https://front.test/api/runtime/rust/projects/7/archive/replay', {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json', cookie: 'rust_access_token=mock' },
    body: JSON.stringify(data),
  });
const change = (ts: number, tag = 'A', value = 1) => ({ ts: stamp(ts), tag, value, good: true });
function reader(signal = new AbortController().signal) {
  return replayReader(7, body.tags, 1000, 3000, signal);
}
beforeEach(() => {
  http.mockReset();
  vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('передаёт курсор и проект по маршруту runtime, сохраняет отказ шлюза', async () => {
  http.mockResolvedValueOnce(Response.json({ code: 'forbidden' }, { status: 403 }));
  const data = { ...body, after: 'opaque+/=' };
  const res = await POST(req(data), ctx);
  expect(res.status).toBe(403);
  expect(http).toHaveBeenCalledExactlyOnceWith(
    'https://gateway.test/api/v1/runtime/projects/7/archive/replay',
    expect.objectContaining({ method: 'POST', body: JSON.stringify(data) }),
  );
  expect(new Headers(http.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer mock');
});
it('отклоняет чужой origin, неверные запросы и Java', async () => {
  const response = await POST(req(body, 'https://other.test'), ctx);
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ message: 'Запрос с другого сайта запрещён' });
  for (const patch of [
    { tags: [] },
    { tags: Array(5001).fill('a') },
    { from: body.to },
    { after: '' },
    { to: 'bad' },
    { projectId: 2 },
  ]) {
    expect((await POST(req({ ...body, ...patch }), ctx)).status).toBe(400);
  }
  vi.stubEnv('RUST_GATEWAY_URL', '');
  expect((await POST(req(body), ctx)).status).toBe(404);
  expect(http).not.toHaveBeenCalled();
});
it('показывает причину 403 и сохраняет подсказку для пустого ответа', async () => {
  const signal = new AbortController().signal;
  http
    .mockResolvedValueOnce(
      Response.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  await expect(replayPage(7, body, signal)).rejects.toThrow('Запрос с другого сайта запрещён');
  await expect(replayPage(7, body, signal)).rejects.toThrow(
    'Нет доступа к проекту или тег отсутствует в текущем выпуске.',
  );
});
it('чтение выпуска без WebSocket сверяет заголовок', async () => {
  http.mockResolvedValueOnce(
    Response.json({ releaseNo: 4, scenes: [] }, { headers: { 'x-release-version': '5' } }),
  );
  await expect(replayScenes(7, new AbortController().signal)).rejects.toThrow('Выпуск изменился');
});
it('объединяет одну миллисекунду с двух страниц без подмешивания будущих точек', async () => {
  http.mockResolvedValueOnce(
    Response.json({
      initial: { A: { ts: stamp(0), good: true, value: 0 } },
      changes: [change(1500)],
      next: 'x',
    }),
  );
  http.mockResolvedValueOnce(
    Response.json({ initial: {}, changes: [change(1500, 'B'), change(2900)] }),
  );
  const advance = reader();
  expect((await advance(1000)).batch).toEqual([change(0, 'A', 0)]);
  expect((await advance(1499)).batch).toEqual([]);
  expect(http).toHaveBeenCalledTimes(1);
  expect((await advance(1500)).batch).toEqual([change(1500), change(1500, 'B')]);
  expect(JSON.parse(String(http.mock.calls[1][1]?.body))).toEqual({ ...body, after: 'x' });
  expect((await advance(3000)).batch).toEqual([change(2900)]);
  await expect(advance(2000)).rejects.toThrow();
});
it('пустой интервал не подставляет значения', async () => {
  http.mockResolvedValueOnce(Response.json({ initial: {}, changes: [] }));
  expect(await reader()(1000)).toEqual({ batch: [], empty: true });
});
it('блокирует повтор курсора и чужие теги', async () => {
  for (const changes of [[change(1000, 'foreign')], [change(2000), change(1500)], [change(3001)]]) {
    http.mockResolvedValueOnce(Response.json({ initial: {}, changes }));
    await expect(reader()(3000)).rejects.toThrow();
  }
  http.mockImplementation(async () =>
    Response.json({ initial: {}, changes: [change(1500)], next: 'repeat' }),
  );
  await expect(reader()(2000)).rejects.toThrow('Курсор');
});
it('отмена останавливает запрос следующей страницы', async () => {
  const control = new AbortController();
  const advance = reader(control.signal);
  http.mockResolvedValueOnce(Response.json({ initial: {}, changes: [change(2000)], next: 'x' }));
  await advance(1000);
  control.abort();
  await expect(advance(2500)).rejects.toThrow();
  expect(http).toHaveBeenCalledOnce();
});
it('отличает false, ноль, текст и недостоверное значение', () => {
  const fields = { bool: new Set(['A']), internal: new Set(['A']) };
  const point = { good: true, ts: stamp(1000), value: 0 };
  expect(replayFrame('A', point, fields)).toMatchObject({ value: false, ts: 1000, internal: true });
  expect(replayFrame('B', point, fields).value).toBe(0);
  expect(replayFrame('B', { ...point, value: '0' }, fields).value).toBe('0');
  expect(replayFrame('B', { ...point, good: false }, fields)).toMatchObject({
    quality: 'bad',
    value: null,
  });
  expect(replayFrame('A', { ...point, value: 2 }, fields).value).toBeNull();
});
