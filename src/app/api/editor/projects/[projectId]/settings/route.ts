import { NextResponse, type NextRequest } from 'next/server';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { parseId, badPath } from '@/server/proxy/editorHistoryProxy';
import { fetchRust, rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { readRustSaveBody } from '@/server/proxy/rustSaveBody';

type Context = { params: Promise<{ projectId: string }> };

async function proxySettings(request: NextRequest, { params }: Context) {
  if (!rustGatewayEnabled()) return new NextResponse(null, { status: 405 });
  const projectId = parseId((await params).projectId);
  if (projectId === null || projectId < 1) return badPath('Неверный id проекта');
  let body: string | undefined;
  if (request.method === 'PUT') {
    if (!rustMutationAllowed(request))
      return NextResponse.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 });
    const input = await readRustSaveBody(request);
    if (typeof input !== 'string') return input;
    body = input;
  }
  const result = await requestWithRustSession(request, (token) =>
    fetchRust(`/editor/projects/${projectId}/settings`, {
      method: request.method,
      body,
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  return rustSessionResponse(request, result);
}
export { proxySettings as GET, proxySettings as PUT };
