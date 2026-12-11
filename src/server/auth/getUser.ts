import { cookies, headers } from 'next/headers';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { readRustPageUser, RUST_PAGE_USER_HEADER } from './rustPageUser';
import { decodeJwtClaims } from '@/server/auth/protected';

export interface SessionUser {
  login: string;
  /** Claim `admin` из JWT: только чтобы показать «Администрирование». */
  admin: boolean;
}

/** Пользователь из cookie (без проверки подписи — её делает бэкенд); `null` — не вошёл. */
export async function getUser(): Promise<SessionUser | null> {
  if (rustGatewayEnabled()) return readRustPageUser((await headers()).get(RUST_PAGE_USER_HEADER));

  const cookieStore = await cookies();
  const token = cookieStore.get('access_token')?.value;

  if (!token) return null;

  const claims = decodeJwtClaims(token) ?? {};
  return {
    login: typeof claims.sub === 'string' ? claims.sub : '',
    admin: claims.admin === true,
  };
}
