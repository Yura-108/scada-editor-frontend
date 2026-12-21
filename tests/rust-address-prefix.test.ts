import { afterEach, expect, it, vi } from 'vitest';
import {
  loadProjectBranches,
  AddressPrefixError,
  saveRustSettings,
} from '@/modules/editor/api/rustProjectSettings';
import { publish, RejectedRelease } from '@/modules/editor/api/rustReleases';
import { PROBLEM_TYPE_PREFIX } from '@/shared/contracts/rust/constants';

const document = { v: 1, internalTags: [], addressPrefix: 'BN1.CIP' } as const;
function mock(data: unknown, status = 200) {
  const fn = vi.fn().mockResolvedValue(Response.json(data, { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}
function problem(status: number, code: string, extra: object) {
  mock({ type: PROBLEM_TYPE_PREFIX + code, code, status, ...extra }, status);
}
const save = () => saveRustSettings(27, { ...document, internalTags: [] }, 7);
afterEach(() => vi.unstubAllGlobals());
it('запрашивает ветки выбранного проекта и передаёт префикс без скобок', async () => {
  const get = mock(['BN1.CIP', 'BN1.Танки']);
  expect(await loadProjectBranches(27)).toEqual(['BN1.CIP', 'BN1.Танки']);
  expect(get).toHaveBeenCalledWith('/api/auth/admin/projects/27/branches', expect.anything());
  const put = mock({ document, version: { versionNo: 8 } });
  await save();
  expect(JSON.parse(put.mock.calls[0][1].body)).toEqual({
    document,
    basedOnVersion: 7,
    saveKind: 'manual',
  });
});
it('не даёт выбирать произвольные адреса при отказе или некорректном ответе', async () => {
  mock({}, 403);
  await expect(loadProjectBranches(27)).rejects.toThrow('администратору');
  mock(['{BN1.CIP}']);
  await expect(loadProjectBranches(27)).rejects.toThrow('Некорректный');
});
it('возвращает ошибку поля префикса из списка замечаний', async () => {
  problem(400, 'validation_failed', {
    errors: [
      { field: 'document.v', message: 'Версия' },
      { field: 'document.addressPrefix', message: 'Ветка удалена' },
    ],
  });
  await expect(save()).rejects.toThrow(AddressPrefixError);
});
it('поясняет задержку публикации прав', async () => {
  problem(503, 'service_unavailable', { reason: 'access_not_ready' });
  await expect(save()).rejects.toThrow('Права проекта ещё не загружены');
});
it('сохраняет код отсутствующего префикса для перехода к настройкам', async () => {
  const issues = [{ code: 'address_prefix_missing', severity: 'error', detail: 'prefix' }];
  problem(422, 'release_rejected', { issues });
  const result = await publish(27, 'Проверка').catch((error) => error);
  expect(result).toBeInstanceOf(RejectedRelease);
  expect(result.issues).toEqual(issues);
});
