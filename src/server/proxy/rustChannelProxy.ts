import { NextResponse, type NextRequest } from 'next/server';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { parseId } from './editorHistoryProxy';
import { fetchRust } from './rustGateway';

type ChannelOptions = Pick<RequestInit, 'method' | 'body' | 'headers' | 'signal'>;

/** Сохраняет problem+json и обновлённые cookie при адаптации успешного ответа. */
export async function proxyRustChannel(
  request: NextRequest,
  path: `/${string}`,
  options: ChannelOptions = {},
  adapt?: (body: unknown) => unknown,
) {
  const session = await requestWithRustSession(request, async (token) => {
    const headers = new Headers(options.headers);
    headers.set('Authorization', `Bearer ${token}`);
    const response = await fetchRust(`/channel${path}`, { ...options, headers });
    if (!response.ok || !adapt || response.status === 204) return response;

    try {
      return Response.json(adapt(await response.json()), { status: response.status });
    } catch {
      return Response.json(
        { message: 'Rust gateway вернул некорректный ответ базы каналов' },
        { status: 502 },
      );
    }
  });
  return rustSessionResponse(request, session);
}

export const rustChannelWriteDenied = (request: NextRequest) =>
  rustMutationAllowed(request)
    ? null
    : NextResponse.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 });

export function asPositiveId(value: unknown): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return;
  const id = parseId(value);
  return id !== null && id > 0 ? id : undefined;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function readChannelList<T>(body: unknown, key: string): T[] {
  const list = asRecord(body)?.[key];
  if (!Array.isArray(list)) throw new Error('Ответ Rust не содержит список');
  return list;
}
