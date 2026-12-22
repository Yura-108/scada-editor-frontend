import { fetchProjectTable } from './rustTableProxy';
import { NextResponse, type NextRequest } from 'next/server';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { RUST_ROUTE_UNAVAILABLE } from '@/shared/api/rustRouteStatus';
import { badPath, buildVersionsQuery, parseId } from './editorHistoryProxy';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { RUST_SCENE_FORMAT, SCENE_FORMAT_HEADER } from '@/shared/api/sceneResponseHeaders';
import type { SceneList } from '@/shared/contracts/rust/SceneList';
import { fetchRust } from './rustGateway';

export async function proxyRustScene(
  request: NextRequest,
  projectId: number,
  sceneId: number,
  {
    document,
    suffix = '',
    method = document === undefined ? 'GET' : 'PUT',
  }: { document?: string; suffix?: string; method?: 'GET' | 'PUT' | 'POST' } = {},
) {
  const session = await requestWithRustSession(request, async (token) => {
    const headers = { Authorization: `Bearer ${token}` };
    // Rust читает документ по глобальному ID; принадлежность проверяем по списку проекта.
    const list = await fetchRust(`/editor/projects/${projectId}/scenes`, { headers });
    if (!list.ok) return list;

    const body: Partial<SceneList> | null = await list.json().catch(() => null);
    if (!Array.isArray(body?.items)) {
      return Response.json({ message: 'Некорректный список схем Rust' }, { status: 502 });
    }
    if (!body.items.some((scene) => scene?.id === sceneId)) {
      return Response.json({ message: 'Схема не найдена в выбранном проекте' }, { status: 404 });
    }
    return fetchRust(`/editor/scenes/${sceneId}${suffix}`, {
      headers,
      ...(method !== 'GET' && { method, body: document }),
    });
  });

  const response = rustSessionResponse(request, session);
  response.headers.set(SCENE_FORMAT_HEADER, RUST_SCENE_FORMAT);
  return response;
}

export async function proxyRustSceneHistory(
  request: NextRequest,
  params: Record<string, string | string[]>,
  operation?: 'at' | 'restore',
) {
  const settings = params.docType === 'settings';
  const table = params.docType === 'data-tables';
  if (!table && !settings && params.docType !== 'scenes') {
    return NextResponse.json(
      { code: RUST_ROUTE_UNAVAILABLE, message: 'Этот раздел ещё не подключён к Rust gateway' },
      { status: 501 },
    );
  }
  const documentId = parseId(params.id);
  if (documentId === null || documentId < 1) return badPath('Неверный id документа');
  const search = request.nextUrl.searchParams;
  const projectId = settings ? documentId : parseId(search.get('project_id'));
  if (projectId === null || projectId < 1) return badPath('Не указан корректный id проекта');

  const proxy = async ({ suffix, method = 'GET' }: { suffix: string; method?: 'GET' | 'POST' }) => {
    if (table) {
      const session = await requestWithRustSession(request, (token) =>
        fetchProjectTable(projectId, documentId, suffix, token, method),
      );
      return rustSessionResponse(request, session);
    }
    if (!settings) return proxyRustScene(request, projectId, documentId, { suffix, method });
    const result = await requestWithRustSession(request, (token) =>
      fetchRust(`/editor/projects/${projectId}/settings${suffix}`, {
        method,
        headers: { Authorization: 'Bearer ' + token },
      }),
    );
    return rustSessionResponse(request, result);
  };

  if (operation === 'at') {
    const time = search.get('time') ?? '';
    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(time) ||
      !Number.isFinite(Date.parse(time))
    ) {
      return badPath('Параметр time должен содержать дату, время и часовой пояс');
    }
    return proxy({
      suffix: `/at?${new URLSearchParams({ time })}`,
    });
  }
  if (operation === 'restore' || params.versionNo !== undefined) {
    const versionNo = parseId(params.versionNo);
    if (versionNo === null || versionNo < 1) return badPath('Неверный номер версии документа');
    if (operation === 'restore') {
      if (!rustMutationAllowed(request)) {
        return NextResponse.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 });
      }
      return proxy({
        suffix: `/versions/${versionNo}/restore`,
        method: 'POST',
      });
    }
    return proxy({ suffix: `/versions/${versionNo}` });
  }

  const query = new URLSearchParams(buildVersionsQuery(search));
  const before = search.get('beforeVersion');
  if (before !== null) query.set('beforeVersion', before);
  const suffix = query.size ? `/versions?${query}` : '/versions';
  return proxy({ suffix });
}
