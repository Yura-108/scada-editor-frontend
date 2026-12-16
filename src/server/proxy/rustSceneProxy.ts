import { NextResponse, type NextRequest } from 'next/server';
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
  { document, suffix = '' }: { document?: string; suffix?: string } = {},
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
      ...(document !== undefined && { method: 'PUT', body: document }),
    });
  });

  const response = rustSessionResponse(request, session);
  response.headers.set(SCENE_FORMAT_HEADER, RUST_SCENE_FORMAT);
  return response;
}

export async function proxyRustSceneHistory(
  request: NextRequest,
  params: Record<string, string | string[]>,
) {
  if (params.docType !== 'scenes') {
    return NextResponse.json(
      { code: RUST_ROUTE_UNAVAILABLE, message: 'Этот раздел ещё не подключён к Rust gateway' },
      { status: 501 },
    );
  }
  const sceneId = parseId(params.id);
  if (sceneId === null || sceneId < 1) return badPath('Неверный id схемы');
  const search = request.nextUrl.searchParams;
  const projectId = parseId(search.get('project_id'));
  if (projectId === null || projectId < 1) return badPath('Не указан корректный id проекта');

  if (params.versionNo !== undefined) {
    const versionNo = parseId(params.versionNo);
    if (versionNo === null || versionNo < 1) return badPath('Неверный номер версии схемы');
    return proxyRustScene(request, projectId, sceneId, { suffix: `/versions/${versionNo}` });
  }

  const query = new URLSearchParams(buildVersionsQuery(search));
  const before = search.get('beforeVersion');
  if (before !== null) query.set('beforeVersion', before);
  const suffix = query.size ? `/versions?${query}` : '/versions';
  return proxyRustScene(request, projectId, sceneId, { suffix });
}
