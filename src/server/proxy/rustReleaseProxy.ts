import { NextResponse, type NextRequest } from 'next/server';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { badPath, parseId } from './editorHistoryProxy';
import { fetchRust, rustGatewayEnabled } from './rustGateway';

type Context = { params: Promise<Record<string, string | string[]>> };
type Target = 'releases' | 'detail' | 'runtime' | 'runtime/prod';

export function rustReleaseRoute(target: Target) {
  return async (request: NextRequest, { params }: Context) => {
    if (!rustGatewayEnabled()) return new NextResponse(null, { status: 404 });
    const { projectId, releaseNo } = await params;
    const id = parseId(projectId);
    if (!id || id < 1) return badPath('Неверный номер проекта');
    const no = parseId(releaseNo);
    if (target === 'detail' && (!no || no < 1)) return badPath('Неверный номер выпуска');
    const suffix = target === 'detail' ? 'releases/' + no : target;
    const method = request.method;
    let body: string | undefined;
    if (method !== 'GET') {
      if (!rustMutationAllowed(request))
        return NextResponse.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 });
      const data = await request.json().catch(() => null);
      if (target === 'runtime') {
        if (typeof data?.inOperation !== 'boolean')
          return badPath('Укажите состояние эксплуатации');
        body = JSON.stringify({ inOperation: data.inOperation });
      } else if (target === 'runtime/prod') {
        if (!Number.isSafeInteger(data?.releaseNo) || data.releaseNo < 1)
          return badPath('Неверный номер выпуска');
        body = JSON.stringify({ releaseNo: data.releaseNo });
      } else {
        if (
          !data ||
          typeof data !== 'object' ||
          Array.isArray(data) ||
          (data.comment !== undefined && typeof data.comment !== 'string')
        )
          return badPath('Неверный комментарий выпуска');
        body = JSON.stringify({ comment: data.comment });
      }
    }
    const session = await requestWithRustSession(request, (token) =>
      fetchRust(`/editor/projects/${id}/${suffix}`, {
        method,
        body,
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    return rustSessionResponse(request, session);
  };
}
