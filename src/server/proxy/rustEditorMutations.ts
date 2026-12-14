import { NextResponse, type NextRequest } from 'next/server';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import { MODEL_FORMAT_VERSION } from '@/shared/contracts/rust/constants';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import { fetchRust, rustGatewayEnabled } from './rustGateway';

function blankScene(name: string): SceneDocument {
  const canvas = { w: 1920, h: 1080 };
  return {
    v: MODEL_FORMAT_VERSION,
    name,
    params: [],
    canvas,
    root: {
      key: 'root',
      name: 'Root',
      place: { x: 0, y: 0, ...canvas },
      properties: [],
      internalTags: [],
      links: [],
      actions: [],
      reactions: [],
      bindings: [],
      gestures: [],
      drawing: [],
      frames: [],
      children: [],
    },
  };
}

const invalid = (message: string) => NextResponse.json({ message }, { status: 400 });

export async function mutateEditor(
  request: NextRequest,
  resource: 'projects' | 'scenes',
  id?: number,
) {
  if (!rustGatewayEnabled()) return new NextResponse(null, { status: 405 });
  if (!rustMutationAllowed(request))
    return NextResponse.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 });
  const method = request.method;
  let path: `/editor/${string}` = `/editor/${resource}`;
  let body: string | undefined;
  if (method !== 'POST') {
    if (!id || !Number.isSafeInteger(id) || id < 1) return invalid('Неверный идентификатор');
    path = `/editor/${resource}/${id}`;
  }
  if (method === 'DELETE') {
    if (resource === 'scenes') {
      const version = Number(request.nextUrl.searchParams.get('basedOnVersion'));
      if (!Number.isSafeInteger(version) || version < 1) return invalid('Нужна версия схемы');
      path = `${path}?basedOnVersion=${version}`;
    }
  } else {
    const data = await request.json().catch(() => null);
    const name = typeof data?.name === 'string' ? data.name.trim() : '';
    if (!name) return invalid('Укажите название');
    if (resource === 'scenes') {
      const project = data.project_id;
      if (!Number.isSafeInteger(project) || project < 1) return invalid('Неверный проект');
      path = `/editor/projects/${project}/scenes`;
      body = JSON.stringify(blankScene(name));
    } else body = JSON.stringify({ name });
  }
  const session = await requestWithRustSession(request, (token) =>
    fetchRust(path, { method, body, headers: { Authorization: `Bearer ${token}` } }),
  );
  const response = rustSessionResponse(request, session);
  if (resource === 'scenes' && method === 'POST' && response.ok) {
    const location = session.upstream.headers.get('Location');
    const sceneId = Number(location?.match(/^\/api\/v1\/editor\/scenes\/([1-9]\d*)$/)?.[1]);
    if (!Number.isSafeInteger(sceneId)) {
      const failure = NextResponse.json(
        { message: 'Шлюз не вернул ID схемы. Обновите список схем.' },
        { status: 502 },
      );
      for (const cookie of response.cookies.getAll()) failure.cookies.set(cookie);
      return failure;
    }
    response.headers.set('X-Rust-Scene-Id', String(sceneId));
  }
  return response;
}
