import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as admin from '@/app/api/auth/admin/[...path]/route';
import { PUT as password } from '@/app/api/auth/me/password/route';
import { passwordProblem } from '@/core/access/password';

const backend = vi.fn<typeof fetch>();
const cookie = 'rust_access_token=opaque';
const gateway = 'https://gateway.test';
const user = { userId: 8, login: 'Инженер', admin: false, enabled: true, templateLibrary: true };
const grant = { view: true, operate: false, edit: true, level: 1 };

beforeEach(() => {
  vi.stubGlobal('fetch', backend.mockReset());
  vi.stubEnv('RUST_GATEWAY_URL', gateway);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function call(
  method: keyof typeof admin,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const req = new NextRequest('https://ui.test/api/auth/admin/' + path, {
    method,
    headers: { cookie, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return admin[method](req, { params: Promise.resolve({ path: path.split('/') }) });
}
function sent(method: string, path: string, body?: unknown) {
  const [url, init] = backend.mock.calls.at(-1)!;
  expect(url).toBe(gateway + '/api/v1/auth/' + path);
  expect(init?.method).toBe(method);
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer opaque');
  expect(init?.body ? JSON.parse(String(init.body)) : undefined).toEqual(body);
}
it('показывает только поля карточки и право на библиотеку', async () => {
  backend.mockResolvedValueOnce(Response.json({ users: [{ ...user, extra: 'ignored' }] }));
  const result = await call('GET', 'users');
  sent('GET', 'admin/users');
  expect(await result.json()).toEqual([
    { id: 8, login: user.login, admin: false, enabled: true, templateLibrary: true },
  ]);
});
it('сохраняет все флаги при создании и изменении', async () => {
  const flags = { admin: false, templateLibrary: true };
  const create = { ...flags, login: user.login, password: 'example' };
  backend.mockResolvedValueOnce(Response.json(user, { status: 201 }));
  const created = await call('POST', 'users', create);
  expect(created.status).toBe(201);
  expect(await created.json()).toMatchObject({ id: 8, templateLibrary: true });
  sent('POST', 'admin/users', create);
  const update = { ...flags, enabled: false };
  backend.mockResolvedValueOnce(Response.json({ ...user, ...update }));
  expect(await (await call('PUT', 'users/8', update)).json()).toMatchObject(update);
  sent('PUT', 'admin/users/8', update);
});
it('читает права по projectId и передаёт уровень 1 при снятии прав', async () => {
  backend.mockResolvedValueOnce(Response.json({ projects: [{ projectId: 3, ...grant }] }));
  expect(await (await call('GET', 'users/8/projects')).json()).toEqual({
    3: { ...grant, level: null },
  });
  for (const next of [
    { ...grant, view: false, edit: false, level: null },
    { ...grant, operate: true, level: 9 },
  ]) {
    backend.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect((await call('PUT', 'users/8/projects/3', next)).status).toBe(204);
    sent('PUT', 'admin/users/8/projects/3', { ...next, level: next.level ?? 1 });
  }
});
it('оборачивает список веток и допускает снятие всех веток', async () => {
  const branches = ['BN1.Линия'];
  backend.mockResolvedValueOnce(Response.json({ branches }));
  expect(await (await call('GET', 'projects/3/branches')).json()).toEqual(branches);
  for (const list of [branches, []]) {
    backend.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect((await call('PUT', 'projects/3/branches', list)).status).toBe(204);
    sent('PUT', 'admin/projects/3/branches', { branches: list });
  }
});
it('сброс пароля, отзыв сеансов, удаление и перепубликация возвращают 204', async () => {
  for (const [method, path, data] of [
    ['PUT', 'users/8/password', { password: ' example ' }],
    ['POST', 'users/8/revoke-sessions'],
    ['DELETE', 'users/8'],
    ['POST', 'resync'],
  ] as const) {
    backend.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const res = await call(method, path, data);
    expect(res.status).toBe(204);
    expect(res.headers.has('set-cookie')).toBe(false);
    sent(method, 'admin/' + path, data);
  }
});
it('при успешной смене своего пароля очищает сеанс', async () => {
  const body = { oldPassword: 'sample', newPassword: 'example' };
  backend.mockResolvedValueOnce(new Response(null, { status: 204 }));
  const res = await password(
    new NextRequest('https://ui.test/api/auth/me/password', {
      method: 'PUT',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({}) },
  );
  sent('PUT', 'me/password', body);
  expect(res.status).toBe(204);
  expect(res.headers.get('set-cookie')).toContain('rust_refresh_token=');
  expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
});
it('до обращения к сервису проверяет путь, источник, формат и наличие сеанса', async () => {
  expect((await call('GET', 'users/8/password')).status).toBe(404);
  expect((await call('POST', 'resync', undefined, { origin: 'https://other.test' })).status).toBe(
    403,
  );
  expect((await call('PUT', 'users/8', {}, { 'content-type': 'text/plain' })).status).toBe(415);
  expect((await call('PUT', 'projects/3/branches', {})).status).toBe(400);
  expect((await call('GET', 'users', undefined, { cookie: 'access_token=java' })).status).toBe(401);
  expect(backend).not.toHaveBeenCalled();
});
it.each([400, 403, 409])('сохраняет ответ problem+json при %i', async (status) => {
  const problem = { detail: 'Отказ', status };
  backend.mockResolvedValueOnce(
    Response.json(problem, { status, headers: { 'Content-Type': 'application/problem+json' } }),
  );
  const response = await call('PUT', 'users/8', {
    enabled: false,
    admin: false,
    templateLibrary: true,
  });
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual(problem);
});
it('не подменяет повреждённый ответ пустым списком', async () => {
  backend.mockResolvedValueOnce(Response.json({}));
  expect((await call('GET', 'projects/3/branches')).status).toBe(502);
});
it('проверяет длину пароля Rust в байтах UTF-8 и символах', () => {
  expect(passwordProblem('я'.repeat(36), true)).toBeNull();
  expect(passwordProblem('я'.repeat(37), true)).toContain('72');
  expect(passwordProblem('я'.repeat(37))).toBeNull();
  expect(passwordProblem('      ', true)).toBeTruthy();
  expect(passwordProblem('😀'.repeat(3), true)).toBeTruthy();
});
