import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  createPagePolicy,
  CSP_HEADER,
  MONITOR_ORIGIN_HEADER,
} from '@/server/security/contentSecurityPolicy';
import { resolveSession } from '@/server/auth/sessionRefresh';
import { fetchRustUser } from '@/server/auth/rustAuthRoutes';
import { readRustCookies } from '@/server/auth/rustCookies';
import { parseRustPageUser, RUST_PAGE_USER_HEADER } from '@/server/auth/rustPageUser';
import type { SessionUser } from '@/server/auth/getUser';
import { finishRustSession, requestWithRustSession } from '@/server/auth/rustSession';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearSessionCookies,
  setSessionCookies,
} from '@/server/auth/setTokenCookies';

const protectedRoutes = [
  '/channels',
  '/editor',
  '/monitor',
  '/automation',
  '/data',
  '/log',
  '/actions',
  '/admin',
];
const authRoutes = ['/login'];

function renderPage(request: NextRequest, rustUser?: SessionUser) {
  const { nonce, policy, reportUrl, wsOrigin } = createPagePolicy(request);
  // Next.js читает nonce из CSP запроса, next-themes получает его из x-nonce.
  const headers = new Headers(request.headers);
  headers.set(CSP_HEADER, policy);
  headers.set('x-nonce', nonce);
  // Заголовок внутренний. Внешнее значение никогда не передаётся в рендер.
  headers.delete(MONITOR_ORIGIN_HEADER);
  if (rustUser && wsOrigin) headers.set(MONITOR_ORIGIN_HEADER, wsOrigin);
  headers.delete(RUST_PAGE_USER_HEADER);
  if (rustUser) headers.set(RUST_PAGE_USER_HEADER, encodeURIComponent(JSON.stringify(rustUser)));

  const response = NextResponse.next({ request: { headers } });
  response.headers.set(CSP_HEADER, policy);
  if (reportUrl) response.headers.set('Reporting-Endpoints', `csp="${reportUrl}"`);
  return response;
}

async function proxyRustPage(request: NextRequest, isProtected: boolean) {
  const { pathname } = request.nextUrl;
  const { access, refresh } = readRustCookies(request);
  const isLoginWithSession = pathname === '/login' && Boolean(access || refresh);
  if (!isProtected && !isLoginWithSession) return renderPage(request);

  const session = await requestWithRustSession(request, fetchRustUser);
  const user =
    session.upstream.ok && parseRustPageUser(await session.upstream.json().catch(() => null));

  if (isLoginWithSession) {
    const response = user
      ? NextResponse.redirect(new URL('/channels', request.url))
      : renderPage(request);
    response.headers.set('Cache-Control', 'no-store');
    return finishRustSession(request, response, session);
  }

  if (session.upstream.status === 401) {
    const target = new URL('/login', request.url);
    if (access || refresh) target.searchParams.set('reason', 'session');
    return finishRustSession(request, NextResponse.redirect(target), session);
  }

  if (!user) {
    const response = new NextResponse('Сервис входа временно недоступен, повторите позже', {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    });
    return finishRustSession(request, response, session);
  }

  const response =
    pathname === '/'
      ? NextResponse.redirect(new URL('/channels', request.url))
      : renderPage(request, user);
  return finishRustSession(request, response, session);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Совпадение только по границе сегмента: startsWith('/log') захватил бы и '/login'.
  const isProtected =
    pathname === '/' ||
    protectedRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
  if (rustGatewayEnabled()) return proxyRustPage(request, isProtected);

  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;

  // Признак «вошёл» для страницы входа — любая из двух cookie: access живёт 8 часов, refresh —
  // неделю, и обновит пару уже защищённая страница, куда уводим.
  if (authRoutes.includes(pathname)) {
    return access || refresh
      ? NextResponse.redirect(new URL('/channels', request.url))
      : renderPage(request);
  }

  if (!isProtected) return renderPage(request);

  const session = await resolveSession(access, refresh);

  // Не вошёл или refresh-токен погашен — на вход; мёртвые cookie стираем, иначе /login
  // принял бы их за вход и вернул сюда же.
  if (session.kind === 'dead') {
    const response = NextResponse.redirect(new URL('/login', request.url));
    if (access || refresh) clearSessionCookies(response.cookies, request);
    return response;
  }

  // Новую пару — и в запрос: серверные компоненты этого же рендера (`getUser`) читают cookie
  // запроса и иначе увидели бы старую.
  if (session.kind === 'refreshed') {
    request.cookies.set(ACCESS_COOKIE, session.pair.token);
    if (session.pair.refreshToken) request.cookies.set(REFRESH_COOKIE, session.pair.refreshToken);
  }

  // auth не ответил (`unavailable`) — пускаем: на вход не выкидываем из‑за моргнувшего gateway,
  // запросы страницы сами получат 503 или 401.
  const response =
    pathname === '/'
      ? NextResponse.redirect(new URL('/channels', request.url))
      : renderPage(request);
  if (session.kind === 'refreshed') setSessionCookies(response.cookies, session.pair, request);
  return response;
}

export const config = {
  matcher: ['/((?!api/|_next/|sandbox/|[^/]+\\.[^/]+$).*)'],
};
