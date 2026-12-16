import { NextRequest } from 'next/server';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { GET as values } from '@/app/api/runtime/rust/projects/[projectId]/archive/values/route';
import { GET as status } from '@/app/api/runtime/rust/archive/status/route';
import { archiveValues, chartSeries } from '@/modules/monitor/api/rustArchive';
import { livePoint, publishTrends, watchTrends } from '@/modules/monitor/model/rustTrendFeed';
import { renderMonitorDrawing } from '@/core/scene/serialization/renderRustScene';
import { trendPens } from '@/core/scene/element/trendSettings';
const http = vi.fn<typeof fetch>();
const ctx = { params: Promise.resolve({ projectId: '7' }) };
const from = new Date(1000).toISOString(),
  to = new Date(2000).toISOString();
const signal = new AbortController().signal;
const request = (q: string) =>
  new NextRequest('https://front.test/?' + q, { headers: { cookie: 'rust_access_token=mock' } });
beforeEach(() => {
  http.mockReset();
  vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('передаёт повторяющиеся пути без подмены параметров и сохраняет ошибку шлюза', async () => {
  const query = new URLSearchParams({ from, to, maxPoints: '2' });
  query.append('tag', 'Путь +&?');
  query.append('tag', 'A');
  http.mockResolvedValueOnce(Response.json({ code: 'forbidden' }, { status: 403 }));
  const result = await values(request(query.toString()), ctx);
  expect(result.status).toBe(403);
  const url = new URL(String(http.mock.calls[0][0]));
  expect(url.pathname).toBe('/api/v1/runtime/projects/7/archive/values');
  expect(url.searchParams.getAll('tag')).toEqual(['Путь +&?', 'A']);
  expect(new Headers(http.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer mock');
});
it('не отправляет неверный интервал, число точек или слишком много тегов', async () => {
  for (const q of [
    'tag=A&maxPoints=1',
    'tag=A&maxPoints=10001',
    'tag=A&to=' + to,
    'tag=A&from=' + to,
    'tag=A&'.repeat(21),
    'tag=',
  ]) {
    expect((await values(request(`from=${from}&to=${to}&${q}`), ctx)).status).toBe(400);
  }
  expect((await values(request(`from=${to}&to=${from}&tag=A`), ctx)).status).toBe(400);
  expect(http).not.toHaveBeenCalled();
});
it('получает состояние runtime только на стенде Rust', async () => {
  http.mockResolvedValueOnce(Response.json({ enabled: false }));
  expect((await status(request(''))).status).toBe(200);
  expect(http.mock.calls[0][0]).toBe('https://gateway.test/api/v1/runtime/archive/status');
  vi.stubEnv('RUST_GATEWAY_URL', '');
  expect((await status(request(''))).status).toBe(404);
});
it('делит запрос по 20 тегов и сохраняет порядок пустых серий', async () => {
  const tags = Array.from({ length: 21 }, (_, i) => 't' + i);
  http.mockImplementation(async (url) =>
    Response.json({
      from,
      to,
      series: new URL(String(url), 'https://front.test').searchParams
        .getAll('tag')
        .map((tag) => ({ tag, points: [], aggregated: false })),
    }),
  );
  const data = await archiveValues(7, [...tags, 't0'], 1000, 2000, signal);
  expect(data.series.map((s) => s.tag)).toEqual(tags);
  expect(http).toHaveBeenCalledTimes(2);
});
it('начинает с initial, не превращает разрыв и строку в ноль', () => {
  const series = chartSeries({
    from,
    to,
    series: [
      {
        tag: 'x',
        initial: { ts: new Date(0).toISOString(), good: true, value: 0 },
        points: [
          { ts: from, good: false },
          { ts: to, good: true, value: '42' },
        ],
        aggregated: true,
      },
    ],
  });
  expect(series.get('x')).toMatchObject({
    initial: { ts: 0, value: 0 },
    points: [
      { ts: 1000, value: null },
      { ts: 2000, value: null },
    ],
    aggregated: true,
  });
});
it('отклоняет чужую серию и точки вне интервала', async () => {
  for (const series of [
    [{ tag: 'y', points: [], aggregated: false }],
    [
      {
        tag: 'x',
        points: [{ ts: new Date(1).toISOString(), good: true, value: 1 }],
        aggregated: false,
      },
    ],
  ]) {
    http.mockResolvedValueOnce(Response.json({ from, to, series }));
    await expect(archiveValues(7, ['x'], 1000, 2000, signal)).rejects.toThrow();
  }
});
it('передаёт все изменения только активному проекту', () => {
  const receive = vi.fn();
  const stop = watchTrends(7, receive);
  const tag = { path: 'A', value: false, quality: 'good' as const, ts: 123 };
  publishTrends(8, [tag]);
  publishTrends(7, [tag, { ...tag, value: true }]);
  stop();
  publishTrends(7, [tag]);
  expect(receive).toHaveBeenCalledOnce();
  expect(receive.mock.calls[0][0]).toHaveLength(2);
  expect(livePoint(tag, 456)).toEqual({ tag: 'A', value: 0, ts: 123 });
  expect(livePoint({ ...tag, quality: 'bad' }, 456).value).toBeNull();
});
it('связывает перья с полными путями и сохраняет коэффициенты', () => {
  const [el] = renderMonitorDrawing(
    {
      id: 's',
      name: 's',
      key: 's',
      place: { x: 0, y: 0, w: 1, h: 1 },
      actions: [],
      bindings: [],
      reads: [],
      gestures: [],
      children: [],
      frames: [],
      properties: [{ key: 'p', name: 'A', path: 'x.A', valueType: 'int' }],
      internalTags: [{ key: 'q', name: 'B', path: 'x.B', valueType: 'bool' }],
      drawing: [
        {
          kind: 'trend',
          key: 'line',
          props: { trend: { pens: [{ property: 'B', k: 5, b: 2 }, { property: 'A' }] } },
        },
      ],
    },
    new Map(),
  );
  expect(trendPens(el)).toMatchObject([
    { tag: 'x.B', k: 5, b: 2 },
    { tag: 'x.A', k: 1, b: 0 },
  ]);
});
