import type { NextRequest } from 'next/server';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { fetchRust } from './rustGateway';

export async function proxyRustRead(request: NextRequest, path: `/${string}`) {
  const session = await requestWithRustSession(request, (token) =>
    fetchRust(path, { headers: { Authorization: `Bearer ${token}` } }),
  );
  return rustSessionResponse(request, session);
}
