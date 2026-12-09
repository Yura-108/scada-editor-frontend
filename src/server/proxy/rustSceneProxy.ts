import type { NextRequest } from 'next/server';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { RUST_SCENE_FORMAT, SCENE_FORMAT_HEADER } from '@/shared/api/sceneResponseHeaders';
import type { SceneList } from '@/shared/contracts/rust/SceneList';
import { fetchRust } from './rustGateway';

export async function proxyRustScene(
  request: NextRequest,
  projectId: number,
  sceneId: number,
  document?: string,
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
    return fetchRust(`/editor/scenes/${sceneId}`, {
      headers,
      ...(document !== undefined && { method: 'PUT', body: document }),
    });
  });

  const response = rustSessionResponse(request, session);
  response.headers.set(SCENE_FORMAT_HEADER, RUST_SCENE_FORMAT);
  return response;
}
