import { GET as atRoute } from '@/app/api/editor/history/[docType]/[id]/at/route';
import { POST as restoreRoute } from '@/app/api/editor/history/[docType]/[id]/restore/[versionNo]/route';
import { GET as listRoute } from '@/app/api/editor/history/[docType]/[id]/versions/route';
import { GET as versionRoute } from '@/app/api/editor/history/[docType]/[id]/versions/[versionNo]/route';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { tablePreview, tableVersions, restoreTable } from '@/modules/data/api/rustTableHistory';

const api = vi.fn<typeof fetch>();
const at = '2026-12-10T12:00:00Z';
const info = (versionNo: number) => ({ kind: 'manual', createdAt: at, versionNo });
const doc = (n: number) => ({
  version: info(n),
  document: {
    v: 1,
    name: 'line',
    columns: [{ name: 'x', valueType: 'json', required: false }],
    rows: [
      ...[null, false, 0, ''].map((x, i) => ({ key: String(i), values: { x } })),
      { key: 'absent', values: {} },
    ],
  },
});
const context = (versionNo?: string) => ({
  params: Promise.resolve({ docType: 'data-tables', id: '7', ...(versionNo && { versionNo }) }),
});
function request(path: string, origin?: string) {
  return new NextRequest('https://ui.test/api/editor/history/data-tables/7/' + path, {
    method: path.startsWith('restore') ? 'POST' : 'GET',
    headers: { cookie: 'rust_access_token=test', ...(origin && { origin }) },
  });
}
beforeEach(() => {
  vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
  vi.stubGlobal('fetch', api.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('проверяет проект перед каждым запросом истории таблицы', async () => {
  api.mockImplementation(async () => Response.json({ items: [{ id: 7 }] }));
  await listRoute(request('versions?project_id=8&beforeVersion=5&limit=2'), context());
  await versionRoute(request('versions/4?project_id=8'), context('4'));
  await atRoute(request('at?project_id=8&time=' + at), context());
  await restoreRoute(request('restore/4?project_id=8'), context('4'));
  const root = 'https://gateway.test/api/v1/editor/data-tables/7';
  const list = 'https://gateway.test/api/v1/editor/projects/8/data-tables';
  expect(api.mock.calls.map(([url]) => url)).toEqual([
    list,
    root + '/versions?limit=2&beforeVersion=5',
    list,
    root + '/versions/4',
    list,
    root + '/at?time=' + encodeURIComponent(at),
    list,
    root + '/versions/4/restore',
  ]);
  expect(api.mock.calls[7][1]?.method).toBe('POST');
  expect(new Headers(api.mock.calls[7][1]?.headers).get('authorization')).toBe('Bearer test');
});
it('не восстанавливает таблицу другого проекта', async () => {
  api.mockResolvedValueOnce(Response.json({ items: [{ id: 8 }] }));
  expect((await restoreRoute(request('restore/3?project_id=8'), context('3'))).status).toBe(404);
  expect(api).toHaveBeenCalledTimes(1);
});
it('отклоняет чужой origin, отсутствие проекта и время без пояса', async () => {
  expect(
    (await restoreRoute(request('restore/3?project_id=8', 'https://other.test'), context('3')))
      .status,
  ).toBe(403);
  expect((await versionRoute(request('versions/4'), context('4'))).status).toBe(400);
  expect((await atRoute(request('at?project_id=8&time=2026-01-01'), context())).status).toBe(400);
  expect(api).not.toHaveBeenCalled();
});
it('передаёт курсор и различает пустые значения и пропуск', async () => {
  api
    .mockResolvedValueOnce(Response.json({ items: [info(3)], nextBeforeVersion: 3 }))
    .mockResolvedValueOnce(Response.json(doc(3)));
  expect((await tableVersions(8, 7, 4)).nextBeforeVersion).toBe(3);
  expect(api.mock.calls[0][0]).toContain('beforeVersion=4');
  expect((await tablePreview(8, 7, at)).document.rows.map((r) => r.cells[0])).toEqual([
    'null',
    'false',
    '0',
    '""',
    '',
  ]);
});
it('отклоняет неверный номер, будущее состояние и дату без версии', async () => {
  api.mockImplementation(async () => Response.json(doc(4)));
  await expect(tablePreview(8, 7, 3)).rejects.toThrow('другую');
  await expect(tablePreview(8, 7, '2025-01-01T00:00:00Z')).rejects.toThrow('другую');
  api.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(tablePreview(8, 7, at)).rejects.toThrow('На этот момент');
});
it('перед POST сверяет актуальность версии и повторно проверяет права', async () => {
  api.mockResolvedValueOnce(Response.json(doc(6))).mockResolvedValueOnce(Response.json(doc(5)));
  await expect(restoreTable(8, 7, 3, 5, () => true)).rejects.toThrow();
  await expect(
    restoreTable(8, 7, 3, 5, vi.fn().mockReturnValueOnce(true).mockReturnValue(false)),
  ).rejects.toThrow();
  expect(api.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
});
it('проверяет источник новой версии и не повторяет неоднозначный POST', async () => {
  for (const source of [3, 2]) {
    api.mockResolvedValueOnce(Response.json(doc(5))).mockResolvedValueOnce(
      Response.json({
        ...doc(6),
        version: { ...info(6), kind: 'restore', restoredFrom: source },
      }),
    );
    const result = restoreTable(8, 7, 3, 5, () => true);
    if (source === 3)
      await expect(result).resolves.toMatchObject({ version: 6, id: 7, dirty: false });
    else await expect(result).rejects.toThrow('проверьте');
  }
  expect(api.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(2);
});
it('объясняет конфликт имени при восстановлении', async () => {
  api
    .mockResolvedValueOnce(Response.json(doc(5)))
    .mockResolvedValueOnce(Response.json({ code: 'conflict' }, { status: 409 }));
  await expect(restoreTable(8, 7, 3, 5, () => true)).rejects.toThrow('Имя таблицы уже занято');
});
