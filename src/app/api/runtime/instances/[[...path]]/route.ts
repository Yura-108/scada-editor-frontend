import { rustPayloadTooLarge } from '@/server/proxy/rustPayload';
import { NextRequest, NextResponse } from 'next/server';
import { rustGatewayEnabled, fetchRust } from '@/server/proxy/rustGateway';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { REQUEST_BODY_LIMIT_BYTES } from '@/shared/contracts/rust/constants';

const fail = (status: number, message: string) =>
  NextResponse.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });

function allowed(method: string, parts: string[]) {
  if (!parts.length) return method === 'GET' || method === 'POST';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(parts[0]) || !['PUT', 'DELETE'].includes(method)) return false;
  if (parts.length === 1) return true;
  if (parts.length !== 3) return false;
  const [, group, key] = parts;
  if (group === 'projects') return /^[1-9]\d*$/.test(key) && Number.isSafeInteger(Number(key));
  return group === 'topics' && /^[a-zA-Z0-9._-]+$/.test(key) && key !== '.' && key !== '..';
}

async function handler(request: NextRequest, { params }: { params: Promise<{ path?: string[] }> }) {
  if (!rustGatewayEnabled()) return fail(404, 'Раздел доступен только на Rust');
  const { path = [] } = await params;
  const { method } = request;
  if (!allowed(method, path)) return fail(400, 'Недопустимый путь или метод');
  if (method !== 'GET' && !rustMutationAllowed(request))
    return fail(403, 'Запрос с другого сайта запрещён');
  let body: string | undefined;
  if (method === 'POST' || (method === 'PUT' && path[1] !== 'projects')) {
    if (
      request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
    )
      return fail(415, 'Ожидается JSON');
    if (Number(request.headers.get('Content-Length')) > REQUEST_BODY_LIMIT_BYTES)
      return rustPayloadTooLarge(REQUEST_BODY_LIMIT_BYTES);
    const data: unknown = await request.json().catch(() => null);
    if (!data || typeof data !== 'object' || Array.isArray(data))
      return fail(400, 'Ожидается объект JSON');
    body = JSON.stringify(data);
    if (new TextEncoder().encode(body).length > REQUEST_BODY_LIMIT_BYTES)
      return rustPayloadTooLarge(REQUEST_BODY_LIMIT_BYTES);
  }
  const suffix = path.length ? '/' + path.join('/') : '';
  const session = await requestWithRustSession(request, (token) =>
    fetchRust(`/runtime/instances${suffix}`, {
      method,
      body,
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  return rustSessionResponse(request, session);
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const DELETE = handler;
