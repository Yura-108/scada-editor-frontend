import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { fetchRust, rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { badPath } from '@/server/proxy/editorHistoryProxy';
import { readRustSaveBody } from '@/server/proxy/rustSaveBody';
import { REPLAY_TAGS_MAX } from '@/shared/contracts/rust/constants';
import type { ReplayRequest } from '@/shared/contracts/rust';
const stamp = z.iso.datetime({ offset: true });
const schema: z.ZodType<ReplayRequest> = z
  .strictObject({
    tags: z
      .array(z.string().refine((tag) => !!tag.trim()))
      .min(1)
      .max(REPLAY_TAGS_MAX),
    from: stamp,
    to: stamp,
    after: z.string().min(1).optional(),
  })
  .refine((data) => Date.parse(data.from) < Date.parse(data.to));
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  if (!rustGatewayEnabled()) return new Response(null, { status: 404 });
  if (!rustMutationAllowed(request))
    return Response.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 });
  const { projectId } = await params;
  if (!/^[1-9]\d*$/.test(projectId) || !Number.isSafeInteger(Number(projectId)))
    return badPath('Некорректный проект');
  const body = await readRustSaveBody(request);
  if (body instanceof Response) return body;
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return badPath('Ожидается JSON');
  }
  if (!schema.safeParse(payload).success)
    return badPath('Проверьте период, список тегов и курсор архива');
  const session = await requestWithRustSession(request, (token) =>
    fetchRust(`/runtime/projects/${projectId}/archive/replay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body,
    }),
  );
  return rustSessionResponse(request, session);
}
