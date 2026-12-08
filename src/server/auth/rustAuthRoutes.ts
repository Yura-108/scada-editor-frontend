import { NextResponse, type NextRequest } from 'next/server';
import {
  fetchRust,
  readRustProblem,
  rustGatewayEnabled,
  rustUnavailable,
} from '@/server/proxy/rustGateway';
import { parseRustPair, readRustCookies, writeRustCookies } from './rustCookies';
import { isHttpsRequest } from './setTokenCookies';
import { finishRustSession, requestWithRustSession } from './rustSession';

function authPostAllowed(request: Request): boolean {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site === 'cross-site' || site === 'same-site') return false;
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  const host = request.headers.get('Host') ?? new URL(request.url).host;
  const frontend = URL.parse(`${isHttpsRequest(request) ? 'https' : 'http'}://${host}`);
  return origin === frontend?.origin;
}

const crossOrigin = () =>
  Response.json(
    { message: 'Запрос авторизации с другого сайта запрещён' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  );

export async function rustLogin(request: Request): Promise<Response> {
  if (!authPostAllowed(request)) return crossOrigin();
  const contentType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return Response.json({ message: 'Для входа нужен запрос JSON' }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => undefined);
  if (body === undefined)
    return Response.json({ message: 'Некорректный запрос входа' }, { status: 400 });

  const upstream = await fetchRust('/auth/login', {
    method: 'POST',
    body: JSON.stringify(body),
  }).catch(rustUnavailable);
  const headers = new Headers({ 'Cache-Control': 'no-store' });

  if (!upstream.ok) {
    const problem = await readRustProblem(upstream);
    if (upstream.status === 429) {
      const header = upstream.headers.get('Retry-After');
      const seconds = Number(header ?? problem?.retryAfterSeconds ?? 60);
      const retryAfter = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 60;
      headers.set('Retry-After', String(retryAfter));
      const minutes = Math.ceil(retryAfter / 60);
      return Response.json(
        { message: `Слишком много неудачных попыток, повторите через ${minutes} мин.` },
        { status: 429, headers },
      );
    }
    const message =
      upstream.status === 401
        ? 'Неверный логин или пароль'
        : typeof problem?.detail === 'string'
          ? problem.detail
          : 'Не удалось войти';
    return Response.json({ message }, { status: upstream.status, headers });
  }

  const pair = parseRustPair(await upstream.json().catch(() => null));
  if (!pair)
    return Response.json(
      { message: 'Rust gateway вернул неполную пару токенов' },
      { status: 502, headers },
    );
  const response = NextResponse.json({ message: 'Успешно' }, { headers });
  writeRustCookies(response.cookies, request, pair);
  return response;
}

export async function rustLogout(request: NextRequest): Promise<Response> {
  if (!authPostAllowed(request)) return crossOrigin();
  const { refresh } = readRustCookies(request);
  if (refresh) {
    await fetchRust('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: refresh }),
    }).catch(rustUnavailable);
  }

  const response = NextResponse.json(
    { message: 'Выход выполнен' },
    {
      headers: { 'Cache-Control': 'no-store' },
    },
  );
  writeRustCookies(response.cookies, request, null);
  return response;
}

export function fetchRustUser(token: string): Promise<Response> {
  return fetchRust('/auth/me', { headers: { Authorization: `Bearer ${token}` } });
}

export async function rustAuthResponse(
  request: NextRequest,
  endpoint: 'me' | 'ws-ticket' | 'refresh',
): Promise<Response> {
  if (!rustGatewayEnabled()) return new NextResponse(null, { status: 404 });
  if (request.method === 'POST' && !authPostAllowed(request)) return crossOrigin();
  const session = await requestWithRustSession(
    request,
    endpoint === 'ws-ticket'
      ? (token) =>
          fetchRust('/auth/ws-ticket', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          })
      : fetchRustUser,
  );

  const { upstream } = session;
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const header of ['Content-Type', 'Retry-After']) {
    const value = upstream.headers.get(header);
    if (value) headers.set(header, value);
  }
  const response =
    endpoint === 'refresh' && upstream.ok
      ? new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
      : new NextResponse(upstream.body, { status: upstream.status, headers });
  return finishRustSession(request, response, session);
}
