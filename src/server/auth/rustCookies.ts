import type { NextRequest } from 'next/server';
import type { TokenPair } from '@/shared/contracts/rust/TokenPair';
import { isHttpsRequest, type CookieTarget } from './setTokenCookies';

const ACCESS_COOKIE = 'rust_access_token';
const REFRESH_COOKIE = 'rust_refresh_token';
const EXPIRES_COOKIE = 'rust_access_expires_at';

export function parseRustPair(data: unknown): TokenPair | null {
  if (!data || typeof data !== 'object') return null;
  const { accessToken, refreshToken, expiresIn, refreshExpiresIn } = data as Partial<TokenPair>;
  if (
    typeof accessToken !== 'string' ||
    !accessToken ||
    typeof refreshToken !== 'string' ||
    !refreshToken ||
    typeof expiresIn !== 'number' ||
    !Number.isSafeInteger(expiresIn) ||
    expiresIn <= 0 ||
    typeof refreshExpiresIn !== 'number' ||
    !Number.isSafeInteger(refreshExpiresIn) ||
    refreshExpiresIn < expiresIn
  )
    return null;
  return { accessToken, refreshToken, expiresIn, refreshExpiresIn };
}

export function readRustCookies(request: NextRequest) {
  return {
    access: request.cookies.get(ACCESS_COOKIE)?.value,
    refresh: request.cookies.get(REFRESH_COOKIE)?.value,
    expiresAt: Number(request.cookies.get(EXPIRES_COOKIE)?.value),
  };
}

export function writeRustCookies(target: CookieTarget, request: Request, pair: TokenPair | null) {
  const options = {
    httpOnly: true,
    secure: isHttpsRequest(request),
    path: '/',
    sameSite: 'lax' as const,
  };
  const maxAge = pair?.expiresIn ?? 0;
  target.set({ ...options, name: ACCESS_COOKIE, value: pair?.accessToken ?? '', maxAge });
  target.set({
    ...options,
    name: REFRESH_COOKIE,
    value: pair?.refreshToken ?? '',
    maxAge: pair?.refreshExpiresIn ?? 0,
  });
  target.set({
    ...options,
    name: EXPIRES_COOKIE,
    value: pair ? String(Math.floor(Date.now() / 1000) + maxAge) : '',
    maxAge,
  });
}
