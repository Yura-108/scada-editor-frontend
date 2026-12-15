import { NextResponse, type NextRequest } from 'next/server';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { RELEASE_VERSION_HEADER } from '@/shared/contracts/rust/constants';
import { monitorSessionId } from '@/shared/api/rustMonitorSession';
import { badPath } from './editorHistoryProxy';
import { fetchRust, rustGatewayEnabled } from './rustGateway';

type Target = 'scenes' | 'scene' | 'sessions' | 'close' | 'objects' | 'component-values' | 'values';
type Context = { params: Promise<Record<string, string>> };
export function rustMonitorRoute(target: Target) {
  return async (request: NextRequest, { params }: Context) => {
    if (!rustGatewayEnabled()) return new NextResponse(null, { status: 404 });
    const { projectId, sessionId } = await params;
    let path: `/runtime/${string}`;
    if (target === 'close') {
      if (!monitorSessionId.test(sessionId)) return badPath('Некорректный сеанс монитора');
      path = `/runtime/sessions/${sessionId}`;
    } else {
      if (!/^[1-9]\d*$/.test(projectId) || !Number.isSafeInteger(Number(projectId)))
        return badPath('Некорректный проект');
      path = `/runtime/projects/${projectId}/${target}`;
      if (target === 'component-values') {
        const ids = request.nextUrl.searchParams.getAll('componentId');
        if (ids.length !== 1 || !ids[0].trim())
          return badPath('Укажите один идентификатор компонента');
        path = `${path}?${new URLSearchParams({ componentId: ids[0] })}`;
      }
      if (target === 'scene') {
        const ids = request.nextUrl.searchParams.getAll('sceneId');
        if (ids.length !== 1 || !ids[0]) return badPath('Не указан экземпляр схемы');
        path = `${path}?${new URLSearchParams({ sceneId: ids[0] })}`;
      }
    }
    if (request.method !== 'GET' && !rustMutationAllowed(request))
      return NextResponse.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 });
    const session = await requestWithRustSession(request, (token) =>
      fetchRust(path, { method: request.method, headers: { Authorization: `Bearer ${token}` } }),
    );
    const response = rustSessionResponse(request, session);
    const release = session.upstream.headers.get(RELEASE_VERSION_HEADER);
    if (release) response.headers.set(RELEASE_VERSION_HEADER, release);
    return response;
  };
}
