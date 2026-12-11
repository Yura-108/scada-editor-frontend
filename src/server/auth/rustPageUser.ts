import type { CurrentUser } from '@/shared/contracts/rust/CurrentUser';
import type { SessionUser } from './getUser';

export const RUST_PAGE_USER_HEADER = 'x-scada-rust-page-user';

export function parseRustPageUser(data: unknown): SessionUser | null {
  if (!data || typeof data !== 'object') return null;
  const { login, admin } = data as Partial<CurrentUser>;
  return typeof login === 'string' && typeof admin === 'boolean' ? { login, admin } : null;
}

export function readRustPageUser(header: string | null): SessionUser | null {
  if (!header) return null;
  try {
    return parseRustPageUser(JSON.parse(decodeURIComponent(header)));
  } catch {
    return null;
  }
}
