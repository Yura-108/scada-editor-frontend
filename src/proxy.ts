import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createPagePolicy, CSP_HEADER } from '@/server/security/contentSecurityPolicy';
import { resolveSession } from '@/server/auth/sessionRefresh';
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

function renderPage(request: NextRequest) {
  const { nonce, policy, reportUrl } = createPagePolicy(request);
  // Next.js читает nonce из CSP запроса, next-themes получает его из x-nonce.
  const headers = new Headers(request.headers);
  headers.set(CSP_HEADER, policy);
  headers.set('x-nonce', nonce);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set(CSP_HEADER, policy);
  if (reportUrl) response.headers.set('Reporting-Endpoints', `csp="${reportUrl}"`);
  return response;
}

export async function proxy(request: NextRequest) {
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;

  const { pathname } = request.nextUrl;

  // Признак «вошёл» для страницы входа — любая из двух cookie: access живёт 8 часов, refresh —
  // неделю, и обновит пару уже защищённая страница, куда уводим.
  if (authRoutes.includes(pathname)) {
    return access || refresh
      ? NextResponse.redirect(new URL('/channels', request.url))
      : renderPage(request);
  }

  // Совпадение только по границе сегмента: голый startsWith('/log') поймал бы и
  // '/login', отправив страницу входа в бесконечный редирект на саму себя.
  const isProtected =
    pathname === '/' ||
    protectedRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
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
