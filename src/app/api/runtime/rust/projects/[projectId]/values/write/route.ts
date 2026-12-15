import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { fetchRust, rustGatewayEnabled } from '@/server/proxy/rustGateway';
import {
  WRITE_VALUES_MAX,
  COMMAND_TIMEOUT_MS,
  REQUEST_BODY_LIMIT_BYTES,
} from '@/shared/contracts/rust/constants';
import type { WriteValues } from '@/shared/contracts/rust/WriteValues';

const schema: z.ZodType<WriteValues> = z.strictObject({
  values: z
    .array(
      z.strictObject({
        path: z.string().min(1),
        value: z.union([z.boolean(), z.string(), z.number()]),
      }),
    )
    .min(1)
    .max(WRITE_VALUES_MAX),
});
const fail = (status: number, message: string) =>
  NextResponse.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  if (!rustGatewayEnabled()) return fail(404, 'Rust недоступен');
  if (!rustMutationAllowed(request)) return fail(403, 'Запрос с другого сайта запрещён');
  const { projectId } = await params;
  if (!/^[1-9]\d*$/.test(projectId) || !Number.isSafeInteger(Number(projectId)))
    return fail(400, 'Некорректный проект');
  if (
    request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
  )
    return fail(415, 'Ожидается JSON');
  if (Number(request.headers.get('Content-Length')) > REQUEST_BODY_LIMIT_BYTES)
    return fail(413, 'Слишком большой запрос');
  const raw = await request.arrayBuffer().catch(() => null);
  if (!raw || raw.byteLength > REQUEST_BODY_LIMIT_BYTES)
    return fail(413, 'Не удалось прочитать запрос или превышен лимит');
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  } catch {
    return fail(400, 'Некорректный JSON');
  }
  const result = schema.safeParse(body);
  if (!result.success) return fail(400, 'Некорректный список значений');
  const { values } = result.data;
  if (new Set(values.map((v) => v.path)).size !== values.length)
    return fail(400, 'Пути тегов не должны повторяться');
  const session = await requestWithRustSession(request, (token) =>
    fetchRust(`/runtime/projects/${projectId}/values/write`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(result.data),
      signal: AbortSignal.timeout(10000 + COMMAND_TIMEOUT_MS * values.length),
    }),
  );
  return rustSessionResponse(request, session);
}
