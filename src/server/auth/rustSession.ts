import { NextResponse, type NextRequest } from 'next/server';
import type { TokenPair } from '@/shared/contracts/rust/TokenPair';
import { fetchRust, readRustProblem, rustUnavailable } from '@/server/proxy/rustGateway';
import { shareRefresh } from './sessionRefresh';
import { parseRustPair, readRustCookies, writeRustCookies } from './rustCookies';

async function rotateRust(refreshToken: string): Promise<TokenPair | null> {
  const response = await fetchRust('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`Обновление Rust-сессии: ${response.status}`);
  const pair = parseRustPair(await response.json());
  if (!pair) throw new Error('Rust gateway вернул неполную пару токенов');
  return pair;
}

const rotateOnce = shareRefresh(rotateRust);

type AuthorizedFetch = (token: string) => Promise<Response>;

const unauthorized = () =>
  Response.json(
    { message: 'Сеанс завершён — войдите снова' },
    { status: 401, headers: { 'Cache-Control': 'no-store' } },
  );

/** Повторяем только token_expired: по контракту шлюз отвечает 401 до обработки запроса. */
export async function requestWithRustSession(request: NextRequest, send: AuthorizedFetch) {
  const { access, refresh, expiresAt } = readRustCookies(request);
  let token = access;
  let pair: TokenPair | undefined;
  let refreshFailed = false;

  if (refresh && (!token || expiresAt - Date.now() / 1000 < 60)) {
    try {
      const updated = await rotateOnce(refresh);
      if (!updated) return { upstream: unauthorized(), clear: true };
      pair = updated;
      token = pair.accessToken;
    } catch {
      refreshFailed = true;
    }
  }

  if (!token) {
    return refreshFailed
      ? { upstream: rustUnavailable() }
      : { upstream: unauthorized(), clear: Boolean(refresh) };
  }

  try {
    let upstream = await send(token);
    if (upstream.status !== 401) return { upstream, pair };
    const problem = await readRustProblem(upstream);
    if (
      problem?.code === 'unauthorized' &&
      problem.reason === 'token_expired' &&
      refresh &&
      !pair
    ) {
      if (refreshFailed) return { upstream: rustUnavailable() };
      const updated = await rotateOnce(refresh);
      if (updated) {
        upstream = await send(updated.accessToken).catch(rustUnavailable);
        if (upstream.status !== 401) return { upstream, pair: updated };
      }
    }
    return { upstream, clear: true };
  } catch {
    return { upstream: rustUnavailable(), pair };
  }
}

/** Пропускаем тело и статус, включая problem+json, и записываем обновлённые cookie. */
export function rustSessionResponse(
  request: NextRequest,
  session: Awaited<ReturnType<typeof requestWithRustSession>>,
) {
  const { upstream } = session;
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const header of ['Content-Type', 'Retry-After']) {
    const value = upstream.headers.get(header);
    if (value) headers.set(header, value);
  }
  const response = new NextResponse(upstream.body, { status: upstream.status, headers });
  return finishRustSession(request, response, session);
}

export function finishRustSession(
  request: NextRequest,
  response: NextResponse,
  session: { pair?: TokenPair; clear?: boolean },
): NextResponse {
  if (session.clear || session.pair)
    writeRustCookies(response.cookies, request, session.pair ?? null);
  return response;
}
