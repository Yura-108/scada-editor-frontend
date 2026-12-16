/// <reference types="vite/client" />
import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RUST_ROUTE_UNAVAILABLE } from '@/shared/api/rustRouteStatus';

// Для каждого экспорта проверяем один маршрут до подменённого шлюза либо явный
// отказ BFF. Обязательные поля тестовых запросов меняются вместе с обработчиками.
// Ответ шлюза намеренно неуспешный. Семантику операций проверяют тесты модулей.
const from = '2026-01-01T00:00:00Z';
const to = '2026-01-02T00:00:00Z';
const tag = 'A.B';
const uuid = '00000000-0000-4000-8000-000000000001';
const segments: Record<string, string> = {
  docType: 'scenes',
  batchId: uuid,
  sessionId: 'test.' + uuid,
};
const queries: Record<string, string> = {
  '/api/device/hierarchy': 'site=A',
  '/api/device/fullHierarchy': 'project=A.B',
  '/api/device/export/gateway': 'root=A.B&controllerId=test&endpoint=test',
  '/api/logs': new URLSearchParams({ from, to }).toString(),
  '/api/runtime/actions': new URLSearchParams({ from, to, projectId: '1' }).toString(),
};
function queryFor(path: string) {
  if (path.endsWith('/at')) return 'project_id=1&time=' + from;
  if (path.endsWith('/archive/values')) return new URLSearchParams({ from, to, tag }).toString();
  if (path.endsWith('/component-values')) return 'componentId=1';
  if (path.startsWith('/api/runtime/rust/') && path.endsWith('/scene')) return 'sceneId=1';
  return queries[path] ?? 'project_id=1&projectId=1&basedOnVersion=1';
}
function testBody(path: string, method: string) {
  if (path === '/api/device/import') {
    const form = new FormData();
    form.append('file', new Blob(['test']), 'test.cdbx');
    return form;
  }
  const data: Record<string, unknown> = {
    '/api/device': { idNode: 'test', parentKey: tag, type: 1 },
    '/api/device/param':
      method === 'PATCH'
        ? { value: [{ key: '1', value: '0' }] }
        : { id: 1, parentKey: tag, value: '0' },
    '/api/logs': [1],
    '/api/lock': [tag],
    '/api/unlock': [tag],
    '/api/editor/scene': { name: 'test', project_id: 1 },
    '/api/editor/project': { name: 'test' },
    '/api/editor/project/[id]': { name: 'test' },
    '/api/editor/projects/[projectId]/runtime': { inOperation: false },
    '/api/editor/projects/[projectId]/runtime/prod': { releaseNo: 1 },
    '/api/runtime/rust/projects/[projectId]/archive/replay': { from, to, tags: [tag] },
    '/api/runtime/rust/projects/[projectId]/values/write': { values: [{ path: tag, value: 0 }] },
  };
  return JSON.stringify(data[path] ?? {});
}

const gateway = 'https://gateway.test';
const origin = 'https://frontend.test';
const routes = import.meta.glob<Record<string, unknown>>('../src/app/api/**/route.ts', {
  eager: true,
});
const methods = new Set(['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'HEAD', 'OPTIONS']);
const handlers = Object.entries(routes).flatMap(([file, mod]) => {
  const path = file.slice('../src/app'.length, -'/route.ts'.length);
  return Object.entries(mod)
    .filter(([method]) => methods.has(method))
    .map(([method, handler]) => ({ path, method, handler }));
});
const http = vi.fn<typeof fetch>();
const unavailable: string[] = [];
const forwarded: string[] = [];
beforeEach(() => {
  vi.stubEnv('RUST_GATEWAY_URL', gateway);
  http
    .mockReset()
    .mockImplementation(async () => Response.json({ message: 'Нет данных' }, { status: 404 }));
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each(handlers)(
  'Rust BFF · $method $path не вызывает Java',
  async ({ path, method, handler }) => {
    const params: Record<string, string | string[]> = {};
    const url = path.replace(/\[+([.\w]+)\]+/g, (_, name: string) => {
      if (name === '...path') {
        const item = method === 'PUT' || method === 'DELETE';
        const parts = path.startsWith('/api/auth/') ? ['users'] : [];
        if (item) parts.push('1');
        params.path = parts;
        return parts.join('/');
      }
      const value = segments[name] ?? '1';
      params[name] = value;
      return value;
    });
    const body = ['GET', 'HEAD'].includes(method) ? undefined : testBody(path, method);
    const request = new NextRequest(origin + url + '?' + queryFor(path), {
      method,
      headers: {
        origin,
        ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }),
        cookie: 'rust_access_token=test; rust_refresh_token=test',
      },
      body,
    });
    if (typeof handler !== 'function') throw new Error('Нет обработчика ' + method + ' ' + path);
    const response: Response = await handler(request, { params: Promise.resolve(params) });
    for (const [input] of http.mock.calls) {
      const target = new URL(input instanceof Request ? input.url : String(input));
      expect(target.origin).toBe(gateway);
      expect(target.pathname).toMatch(/^\/api\/v1\//);
    }
    if (response.status === 501) {
      expect(path).not.toContain('/rust/');
      expect(http).not.toHaveBeenCalled();
      expect(await response.json()).toMatchObject({ code: RUST_ROUTE_UNAVAILABLE });
      unavailable.push(method + ' ' + path);
    } else {
      expect(response.status).toBeLessThan(500);
      expect(http).toHaveBeenCalled();
      forwarded.push(method + ' ' + path);
    }
  },
);

afterAll(() => {
  if (process.env.RUST_ROUTE_AUDIT !== '1') return;
  process.stdout.write(
    [
      'Файлов ' + Object.keys(routes).length + ', методов ' + handlers.length,
      'С вызовом шлюза ' + forwarded.length + ', отключено ' + unavailable.length,
      ...unavailable.sort().map((entry) => '501 ' + entry),
      ...forwarded.sort().map((entry) => 'GATEWAY ' + entry),
    ].join('\n') + '\n',
  );
});
