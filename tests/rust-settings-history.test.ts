import { GET as atRoute } from '@/app/api/editor/history/[docType]/[id]/at/route';
import { POST as restoreRoute } from '@/app/api/editor/history/[docType]/[id]/restore/[versionNo]/route';
import { GET as listRoute } from '@/app/api/editor/history/[docType]/[id]/versions/route';
import { GET as versionRoute } from '@/app/api/editor/history/[docType]/[id]/versions/[versionNo]/route';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import {
  settingsPreview,
  settingsVersions,
  restoreSettings,
} from '@/modules/editor/api/rustSettingsHistory';
const api = vi.fn<typeof fetch>();
const at = '2026-12-10T12:00:00Z';
const info = (versionNo: number) => ({ kind: 'manual', createdAt: at, versionNo });
const doc = (n: number) => ({
  version: info(n),
  document: { v: 1, internalTags: [], addressPrefix: 'Plant.A' },
});
const context = (versionNo?: string) => ({
  params: Promise.resolve({ docType: 'settings', id: '7', ...(versionNo && { versionNo }) }),
});
function request(path: string, origin?: string) {
  return new NextRequest('https://ui.test/api/editor/history/settings/7/' + path, {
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
it('направляет четыре запроса в настройки проекта и не подменяет проект из query', async () => {
  api.mockImplementation(async () => Response.json({}));
  await listRoute(request('versions?project_id=8&beforeVersion=5&limit=2'), context());
  await versionRoute(request('versions/4'), context('4'));
  await atRoute(request('at?time=' + at), context());
  await restoreRoute(request('restore/4'), context('4'));
  const root = 'https://gateway.test/api/v1/editor/projects/7/settings';
  expect(api.mock.calls.map(([url]) => url)).toEqual([
    root + '/versions?limit=2&beforeVersion=5',
    root + '/versions/4',
    root + '/at?time=' + encodeURIComponent(at),
    root + '/versions/4/restore',
  ]);
  expect(api.mock.calls[3][1]?.method).toBe('POST');
  expect(new Headers(api.mock.calls[3][1]?.headers).get('authorization')).toBe('Bearer test');
});
it('отклоняет чужой origin, неверную версию и дату без пояса', async () => {
  expect(
    (await restoreRoute(request('restore/3', 'https://other.test'), context('3'))).status,
  ).toBe(403);
  expect((await versionRoute(request('versions/0'), context('0'))).status).toBe(400);
  expect((await atRoute(request('at?time=2026-01-01'), context())).status).toBe(400);
  expect(api).not.toHaveBeenCalled();
});
it('передаёт курсор и сохраняет префикс в предпросмотре', async () => {
  api
    .mockResolvedValueOnce(Response.json({ items: [info(3)], nextBeforeVersion: 3 }))
    .mockResolvedValueOnce(Response.json(doc(3)));
  expect((await settingsVersions(7, 4)).nextBeforeVersion).toBe(3);
  expect(api.mock.calls[0][0]).toContain('beforeVersion=4');
  expect((await settingsPreview(7, at)).document.addressPrefix).toBe('Plant.A');
});
it('отклоняет другой номер, будущее состояние и дату без версии', async () => {
  api.mockImplementation(async () => Response.json(doc(4)));
  await expect(settingsPreview(7, 3)).rejects.toThrow('другую');
  await expect(settingsPreview(7, '2025-01-01T00:00:00Z')).rejects.toThrow('другую');
  api.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(settingsPreview(7, at)).rejects.toThrow('нет сохранённых');
});
it('перед POST сверяет актуальность версии и повторно проверяет права', async () => {
  api.mockResolvedValueOnce(Response.json(doc(6))).mockResolvedValueOnce(Response.json(doc(5)));
  await expect(restoreSettings(7, 3, 5, () => true)).rejects.toThrow();
  await expect(
    restoreSettings(7, 3, 5, vi.fn().mockReturnValueOnce(true).mockReturnValue(false)),
  ).rejects.toThrow();
  expect(api.mock.calls.every(([, init]) => !init?.method)).toBe(true);
});
it('проверяет источник новой версии и не повторяет неоднозначный POST', async () => {
  for (const source of [3, 2]) {
    api.mockResolvedValueOnce(Response.json(doc(5))).mockResolvedValueOnce(
      Response.json({
        ...doc(6),
        version: { ...info(6), kind: 'restore', restoredFrom: source },
      }),
    );
    const result = restoreSettings(7, 3, 5, () => true);
    if (source === 3) await expect(result).resolves.toBe(6);
    else await expect(result).rejects.toThrow('Проверьте');
  }
  expect(api.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(2);
});
