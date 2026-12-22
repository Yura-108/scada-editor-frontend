import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchRust } from '@/server/proxy/rustGateway';
import { errorTextFromJson, readBackendError } from '@/core/access';
import { loadRustSettings } from '@/modules/editor/api/rustProjectSettings';
import {
  releaseList,
  runtimeInfo,
  changeRuntime,
  publish,
} from '@/modules/editor/api/rustReleases';
import { tableRequest } from '@/modules/data/api/rustTables';

const http = vi.fn<typeof fetch>();
beforeEach(() => {
  http.mockReset();
  vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const problem = (code: string, extra: object) => ({
  type: 'urn:scada:problem:' + code,
  code,
  ...extra,
});
const unavailable = (seconds?: number, header?: string, reason = 'dependency_unavailable') =>
  Response.json(problem('service_unavailable', { reason, retryAfterSeconds: seconds }), {
    status: 503,
    headers: {
      'Content-Type': 'application/problem+json',
      ...(header ? { 'Retry-After': header } : {}),
    },
  });

it('403 для настроек, выпуска и эксплуатации не раскрывает существование проекта', async () => {
  http.mockImplementation(async () =>
    Response.json(problem('forbidden', { reason: 'no_project_access', detail: 'not found' }), {
      status: 403,
    }),
  );
  for (const send of [
    () => loadRustSettings(7),
    () => releaseList(7),
    () => publish(7, ''),
    () => runtimeInfo(7),
    () => changeRuntime(7, { inOperation: true }),
    () => changeRuntime(7, { releaseNo: 2 }),
  ]) {
    await expect(send()).rejects.toThrow('Нет доступа к проекту');
  }
});
it.each([
  [1048576, '1 МиБ'],
  [16777216, '16 МиБ'],
  [33554432, '32 МиБ'],
  [12345, '12345 байт'],
] as const)('413 показывает полученный предел %i', async (limitBytes, label) => {
  const data = problem('payload_too_large', { limitBytes });
  expect(errorTextFromJson(413, data)).toContain(label);
  http.mockResolvedValueOnce(Response.json(data, { status: 413 }));
  await expect(tableRequest('/table')).rejects.toThrow(label);
});
it('413 без предела не придумывает размер', () => {
  expect(errorTextFromJson(413, problem('payload_too_large', {}))).not.toContain('МиБ');
});
it('GET ждёт больший из двух сроков и повторяет запрос только один раз', async () => {
  vi.useFakeTimers();
  http.mockResolvedValueOnce(unavailable(1, '2')).mockResolvedValueOnce(unavailable(3));
  const result = fetchRust('/editor/projects');
  await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
  await vi.advanceTimersByTimeAsync(1800);
  expect(http).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(200);
  const response = await result;
  expect(response.headers.get('Retry-After')).toBe('3');
  expect(await readBackendError(response)).toContain('через 3 с');
  expect(http).toHaveBeenCalledTimes(2);
});
it.each(['PUT', 'POST', 'PATCH', 'DELETE'])(
  'не повторяет %s и учитывает заголовок без поля JSON',
  async (method) => {
    http.mockResolvedValueOnce(unavailable(undefined, '2'));
    const response = await fetchRust('/channel/params', { method });
    expect(await readBackendError(response)).toContain('через 2 с');
    expect(http).toHaveBeenCalledTimes(1);
  },
);
it('не повторяет при длинной паузе, ошибке прав или неверном сроке', async () => {
  for (const failure of [
    unavailable(30),
    unavailable(1, '1', 'access_not_ready'),
    unavailable(-1, 'bad'),
  ]) {
    http.mockResolvedValueOnce(failure);
    expect((await fetchRust('/editor/projects')).status).toBe(503);
  }
  expect(http).toHaveBeenCalledTimes(3);
});
