import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as logout } from '@/app/api/auth/logout/route';
import { GET as me } from '@/app/api/auth/me/route';
import { POST as wsTicket } from '@/app/api/auth/ws-ticket/route';
import { proxy } from '@/proxy';
import { protectedRoute } from '@/server/auth/protected';
import { RUST_PAGE_USER_HEADER } from '@/server/auth/rustPageUser';

const gateway = 'http://rust-gateway.test';
const fetchBackend = vi.fn<typeof fetch>();
const pair = {
  accessToken: 'opaque-access',
  refreshToken: 'opaque-refresh',
  expiresIn: 321,
  refreshExpiresIn: 654,
};
const user = { userId: 7, login: 'Инженер', admin: false, templateLibrary: true, projects: [] };
const request = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(`https://rust.test${path}`, init);
const expired = () =>
  Response.json(
    {
      code: 'unauthorized',
      reason: 'token_expired',
    },
    { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
  );

beforeEach(() => {
  fetchBackend.mockReset();
  vi.stubGlobal('fetch', fetchBackend);
  vi.stubEnv('RUST_GATEWAY_URL', `${gateway}/`);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('BFF авторизации Rust', () => {
  it('проксирует вход, сохраняет непрозрачные токены с серверными сроками и не отдаёт их браузерному JS', async () => {
    fetchBackend.mockResolvedValueOnce(Response.json(pair));
    const credentials = JSON.stringify({ login: ' Инженер', password: 'password' });

    const response = await login(
      request('/api/auth/login', {
        method: 'POST',
        body: credentials,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    expect(fetchBackend).toHaveBeenCalledExactlyOnceWith(
      `${gateway}/api/v1/auth/login`,
      expect.objectContaining({ body: credentials, cache: 'no-store', redirect: 'error' }),
    );
    expect(await response.json()).toEqual({ message: 'Успешно' });
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^rust_access_token=opaque-access;.*Max-Age=321;.*Secure;.*HttpOnly/i),
      expect.stringMatching(
        /^rust_refresh_token=opaque-refresh;.*Max-Age=654;.*Secure;.*HttpOnly/i,
      ),
      expect.stringContaining('rust_access_expires_at='),
    ]);
  });

  it('отклоняет запрос на выдачу билета с другого origin', async () => {
    const response = await wsTicket(
      request('/api/auth/ws-ticket', {
        method: 'POST',
        headers: { Origin: 'https://other.rust.test', cookie: 'rust_access_token=opaque-access' },
      }),
    );
    expect(response.status).toBe(403);
    expect(fetchBackend).not.toHaveBeenCalled();
  });

  it('разделяет сессии Java и Rust и не вызывает Java-маршрут при включённом Rust', async () => {
    const handler = vi.fn();
    const java = protectedRoute(handler);
    const javaCookies = { cookie: 'access_token=java; refresh_token=java-refresh' };

    expect((await me(request('/api/auth/me', { headers: javaCookies }))).status).toBe(401);
    expect(
      (
        await java(request('/api/editor/projects', { headers: javaCookies }), {
          params: Promise.resolve({}),
        })
      ).status,
    ).toBe(501);
    expect(handler).not.toHaveBeenCalled();
    expect(fetchBackend).not.toHaveBeenCalled();
  });

  it('делит одну ротацию между параллельными запросами, повторяет только после token_expired', async () => {
    const auth = { cookie: 'rust_access_token=old; rust_refresh_token=refresh-for-retry' };
    fetchBackend.mockImplementation(async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) return Response.json(pair);
      return new Headers(init?.headers).get('Authorization') === 'Bearer old'
        ? expired()
        : Response.json(user);
    });

    const replies = await Promise.all([
      me(request('/api/auth/me', { headers: auth })),
      me(request('/api/auth/me', { headers: auth })),
    ]);

    const rotations = fetchBackend.mock.calls.filter(
      ([url]) => url === `${gateway}/api/v1/auth/refresh`,
    );
    expect(rotations).toHaveLength(1);
    expect(JSON.parse(String(rotations[0][1]?.body))).toEqual({
      refreshToken: 'refresh-for-retry',
    });
    expect(fetchBackend).toHaveBeenCalledTimes(5);
    for (const response of replies) {
      expect(await response.json()).toEqual(user);
      expect(response.headers.get('set-cookie')).toContain('rust_access_token=opaque-access');
    }
  });

  it('обновляет пару заранее и выдаёт новый одноразовый билет', async () => {
    const expires = Math.floor(Date.now() / 1000) + 10;
    fetchBackend
      .mockResolvedValueOnce(Response.json(pair))
      .mockResolvedValueOnce(Response.json({ ticket: 'once', expiresIn: 30 }));

    const response = await wsTicket(
      request('/api/auth/ws-ticket', {
        method: 'POST',
        headers: {
          cookie: `rust_access_token=almost-expired; rust_refresh_token=refresh-ahead; rust_access_expires_at=${expires}`,
        },
      }),
    );

    expect(await response.json()).toEqual({ ticket: 'once', expiresIn: 30 });
    const [url, init] = fetchBackend.mock.calls[1];
    expect(url).toBe(`${gateway}/api/v1/auth/ws-ticket`);
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer opaque-access');
  });

  it('при недоступности refresh сохраняет cookie и возвращает 503', async () => {
    fetchBackend.mockResolvedValueOnce(expired()).mockRejectedValueOnce(new Error('gateway down'));
    const response = await me(
      request('/api/auth/me', {
        headers: { cookie: 'rust_access_token=old; rust_refresh_token=refresh-outage' },
      }),
    );
    expect(response.status).toBe(503);
    expect(response.headers.has('set-cookie')).toBe(false);
  });

  it('отправляет отозванный сеанс на страницу входа и очищает Rust-cookie', async () => {
    fetchBackend.mockResolvedValueOnce(
      Response.json(
        {
          code: 'unauthorized',
          reason: 'session_revoked',
        },
        { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    );

    const response = await proxy(
      request('/editor', {
        headers: { cookie: 'rust_access_token=revoked; rust_refresh_token=unused' },
      }),
    );

    expect(response.headers.get('location')).toBe('https://rust.test/login?reason=session');
    expect(response.headers.getSetCookie()).toHaveLength(3);
    expect(response.headers.getSetCookie().every((cookie) => cookie.includes('Max-Age=0'))).toBe(
      true,
    );
    expect(fetchBackend).toHaveBeenCalledTimes(1);
  });

  it('показывает форму входа без сеанса и не обращается к шлюзу', async () => {
    const response = await proxy(request('/login'));

    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.has('location')).toBe(false);
    expect(fetchBackend).not.toHaveBeenCalled();
  });

  it('перенаправляет со страницы входа после подтверждения активного сеанса', async () => {
    fetchBackend.mockResolvedValueOnce(Response.json(user));
    const response = await proxy(
      request('/login', { headers: { cookie: 'rust_access_token=active' } }),
    );

    expect(response.headers.get('location')).toBe('https://rust.test/channels');
    expect(fetchBackend).toHaveBeenCalledExactlyOnceWith(
      `${gateway}/api/v1/auth/me`,
      expect.objectContaining({ headers: expect.any(Headers) }),
    );
  });

  it('показывает форму входа при недоступном шлюзе и сохраняет cookie', async () => {
    fetchBackend.mockRejectedValue(new Error('gateway down'));
    const headers = { cookie: 'rust_access_token=old; rust_refresh_token=refresh-login-outage' };
    const response = await proxy(request('/login', { headers }));

    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.has('location')).toBe(false);
    expect(response.headers.has('set-cookie')).toBe(false);
    expect((await proxy(request('/channels', { headers }))).status).toBe(503);
  });

  it('показывает форму входа и удаляет cookie отозванного сеанса', async () => {
    fetchBackend.mockResolvedValueOnce(new Response(null, { status: 401 }));
    const response = await proxy(
      request('/login', { headers: { cookie: 'rust_access_token=revoked' } }),
    );

    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.has('location')).toBe(false);
    expect(response.headers.getSetCookie()).toHaveLength(3);
    expect(response.headers.getSetCookie().every((cookie) => cookie.includes('Max-Age=0'))).toBe(
      true,
    );
  });

  it('передаёт монитору только адрес WebSocket из политики страницы', async () => {
    vi.stubEnv('RUST_RUNTIME_WS_URL', 'wss://public.test:9443');
    fetchBackend.mockResolvedValueOnce(Response.json(user));
    const result = await proxy(
      request('/monitor', {
        headers: {
          cookie: 'rust_access_token=opaque-access',
          'x-scada-monitor-origin': 'wss://other.test',
        },
      }),
    );
    const origin = result.headers.get('x-middleware-request-x-scada-monitor-origin');
    expect(origin).toBe('wss://public.test:9443');
    expect(result.headers.get('Content-Security-Policy')).toContain(origin);
  });

  it('передаёт в рендер профиль шлюза и отбрасывает одноимённый заголовок пользователя', async () => {
    fetchBackend.mockResolvedValueOnce(Response.json(user));
    const response = await proxy(
      request('/editor', {
        headers: {
          cookie: 'rust_access_token=opaque-access',
          [RUST_PAGE_USER_HEADER]: '%7B%22login%22%3A%22forged%22%2C%22admin%22%3Atrue%7D',
        },
      }),
    );
    const forwarded = response.headers.get(`x-middleware-request-${RUST_PAGE_USER_HEADER}`);
    expect(JSON.parse(decodeURIComponent(forwarded ?? ''))).toEqual({
      login: user.login,
      admin: false,
    });
    expect(response.headers.get('Content-Security-Policy')).toContain('frame-ancestors');
  });

  it('на выходе передаёт Rust refresh-токен и удаляет Rust-cookie при сбое связи', async () => {
    fetchBackend.mockRejectedValueOnce(new Error('gateway down'));
    const response = await logout(
      request('/api/auth/logout', {
        method: 'POST',
        headers: { cookie: 'rust_refresh_token=rust-logout; refresh_token=java-logout' },
      }),
    );
    expect(fetchBackend).toHaveBeenCalledExactlyOnceWith(
      `${gateway}/api/v1/auth/logout`,
      expect.objectContaining({ method: 'POST', body: '{"refreshToken":"rust-logout"}' }),
    );
    expect(response.status).toBe(200);
    expect(
      response.headers
        .getSetCookie()
        .every((cookie) => cookie.startsWith('rust_') && cookie.includes('Max-Age=0')),
    ).toBe(true);
  });
});
