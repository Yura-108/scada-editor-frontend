import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { GET as list, POST as create } from '@/app/api/editor/projects/[projectId]/releases/route';
import { GET as details } from '@/app/api/editor/projects/[projectId]/releases/[releaseNo]/route';
import { GET as runtime, PUT as toggle } from '@/app/api/editor/projects/[projectId]/runtime/route';
import { PUT as prod } from '@/app/api/editor/projects/[projectId]/runtime/prod/route';
import { changeRuntime, publish, runtimeInfo } from '@/modules/editor/api/rustReleases';
import { parseRuntimeInfo } from '@/core/project/releases/releasesApi';

const http = vi.fn<typeof fetch>();
const ctx = { params: Promise.resolve({ projectId: '7', releaseNo: '4' }) };
function req(method: string, body?: unknown, origin = 'https://front.test') {
  return new NextRequest('https://front.test/api/editor/projects/7', {
    method,
    headers: { cookie: 'rust_access_token=editor', origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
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
describe('Выпуски Rust', () => {
  it.each([
    [list, 'GET', 'releases', undefined, 200],
    [details, 'GET', 'releases/4', undefined, 200],
    [create, 'POST', 'releases', { comment: 'Проверка' }, 201],
    [runtime, 'GET', 'runtime', undefined, 200],
    [prod, 'PUT', 'runtime/prod', { releaseNo: 4 }, 200],
    [toggle, 'PUT', 'runtime', { inOperation: false }, 200],
  ] as const)(
    'передаёт запрос №%# через Rust-сессию',
    async (route, method, path, body, status) => {
      http.mockResolvedValueOnce(Response.json({ ok: true }, { status }));
      const response = await route(req(method, body), ctx);
      expect(response.status).toBe(status);
      expect(http).toHaveBeenCalledExactlyOnceWith(
        'https://gateway.test/api/v1/editor/projects/7/' + path,
        expect.objectContaining({ method, body: JSON.stringify(body) }),
      );
      expect(new Headers(http.mock.calls[0][1]?.headers).get('authorization')).toBe(
        'Bearer editor',
      );
    },
  );
  it('отклоняет чужой origin и неверные номера и флаги до вызова шлюза', async () => {
    expect((await prod(req('PUT', { releaseNo: 4 }, 'https://other.test'), ctx)).status).toBe(403);
    expect((await prod(req('PUT', { versionNo: 4 }), ctx)).status).toBe(400);
    expect((await toggle(req('PUT', { inOperation: 'false' }), ctx)).status).toBe(400);
    expect(
      (await details(req('GET'), { params: Promise.resolve({ projectId: '7', releaseNo: '0' }) }))
        .status,
    ).toBe(400);
    expect(http).not.toHaveBeenCalled();
  });
  it('сохраняет весь отчёт об ошибках и предупреждениях', async () => {
    const issues = [
      {
        severity: 'error',
        code: 'invalid',
        detail: 'Ошибка',
        scene: '12',
        component: '3',
        field: 'name',
      },
      { severity: 'warning', code: 'outside_branches', path: 'BN1.X', detail: 'Вне ветки' },
    ];
    http.mockResolvedValueOnce(
      Response.json(
        { type: 'urn:scada:problem:release_rejected', code: 'release_rejected', issues },
        { status: 422, headers: { 'content-type': 'application/problem+json' } },
      ),
    );
    const response = await create(req('POST', { comment: 'Тест' }), ctx);
    expect(response.status).toBe(422);
    http.mockResolvedValueOnce(response);
    await expect(publish(7, 'Тест')).rejects.toMatchObject({ issues });
  });
  it('не подменяет ошибку эксплуатации локальным успехом', async () => {
    http.mockResolvedValueOnce(
      Response.json(
        { type: 'urn:scada:problem:conflict', code: 'conflict', detail: 'no_prod_release' },
        { status: 409 },
      ),
    );
    await expect(changeRuntime(7, { inOperation: true })).rejects.toThrow('назначьте prod');
    http.mockResolvedValueOnce(Response.json({ inOperation: true, prodReleaseNo: 0 }));
    await expect(runtimeInfo(7)).rejects.toThrow('Некорректный ответ');
  });
  it('читает оба формата prod и отсутствие выпуска', () => {
    expect(parseRuntimeInfo({ inOperation: true, prodReleaseNo: 4 })).toEqual({
      inOperation: true,
      prodVersionNo: 4,
    });
    expect(parseRuntimeInfo({ inOperation: false, prodVersionNo: 3 })?.prodVersionNo).toBe(3);
    expect(parseRuntimeInfo({ inOperation: false })?.prodVersionNo).toBeNull();
  });
});
