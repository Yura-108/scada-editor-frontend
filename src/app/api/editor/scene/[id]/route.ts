import { mutateEditor } from '@/server/proxy/rustEditorMutations';
import { NextResponse, type NextRequest } from 'next/server';
import { protectedRoute } from '@/server/auth/protected';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { readRustSaveBody } from '@/server/proxy/rustSaveBody';
import { backendErrorResponse } from '@/server/proxy/backendProxy';
import { badPath, parseId } from '@/server/proxy/editorHistoryProxy';
import { proxyRustScene } from '@/server/proxy/rustSceneProxy';
import { SCENE_VERSION_HEADER } from '@/shared/api/sceneResponseHeaders';

const BACKEND_URL = process.env.BACKEND_URL_EDITOR || 'http://localhost:8080';

function parseProjectId(searchParams: URLSearchParams) {
  return parseId(searchParams.get('project_id') ?? searchParams.get('projectId'));
}

function invalidProjectId() {
  return NextResponse.json(
    { error: 'Параметр project_id обязателен и должен быть целым числом (int64)' },
    { status: 400 },
  );
}

async function javaVersion(sceneId: number, headers: HeadersInit): Promise<string | undefined> {
  const response = await fetch(`${BACKEND_URL}/api/editor/scenes/${sceneId}/versions?limit=1`, {
    headers,
    cache: 'no-store',
  });
  if (!response.ok) return undefined;
  const list = await response.json().catch(() => null);
  const version = Array.isArray(list) ? list[0]?.version_no : undefined;
  return Number.isSafeInteger(version) ? String(version) : 'none';
}

export const GET = protectedRoute(
  async (request, { token, params }) => {
    const id = parseId(params.id);
    if (id === null) return badPath('Неверный id схемы');

    const projectId = parseProjectId(request.nextUrl.searchParams);
    if (projectId === null) return invalidProjectId();

    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    // Java отдаёт номер отдельно. Считываем его до документа, чтобы базовая версия
    // не оказалась новее дерева, которое редактор будет редактировать.
    const version =
      request.nextUrl.searchParams.get('with_version') === '1'
        ? await javaVersion(id, headers).catch(() => undefined)
        : undefined;
    const response = await fetch(
      `${BACKEND_URL}/api/editor/components/${id}?project_id=${projectId}`,
      { method: 'GET', headers },
    );
    if (!response.ok) return backendErrorResponse(response);

    const out = new NextResponse(response.body, {
      status: response.status,
      headers: { 'Content-Type': 'application/json' },
    });
    if (version !== undefined) out.headers.set(SCENE_VERSION_HEADER, version);
    return out;
  },
  async (request: NextRequest, { params }) => {
    const id = parseId((await params).id);
    if (id === null || id < 1) return badPath('Неверный id схемы');

    const projectId = parseProjectId(request.nextUrl.searchParams);
    if (projectId === null || projectId < 1) return invalidProjectId();
    return proxyRustScene(request, projectId, id);
  },
);

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (!rustGatewayEnabled()) return new NextResponse(null, { status: 405 });
  if (!rustMutationAllowed(request)) {
    return NextResponse.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (id === null || id < 1) return badPath('Неверный id схемы');
  const projectId = parseProjectId(request.nextUrl.searchParams);
  if (projectId === null || projectId < 1) return invalidProjectId();

  const body = await readRustSaveBody(request);
  return typeof body === 'string'
    ? proxyRustScene(request, projectId, id, { document: body })
    : body;
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return mutateEditor(request, 'scenes', Number((await params).id));
}
