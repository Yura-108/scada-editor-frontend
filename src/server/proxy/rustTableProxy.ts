import type { NextRequest } from 'next/server';
import { requestWithRustSession, rustSessionResponse } from '@/server/auth/rustSession';
import type { DataTableList } from '@/shared/contracts/rust';
import { badPath } from './editorHistoryProxy';
import { fetchRust, rustGatewayEnabled } from './rustGateway';
import { readRustSaveBody } from './rustSaveBody';

function validId(id?: string | null) {
  return !!id && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id));
}
type Context = { params: Promise<{ projectId: string; tableId?: string }> };
export function tableRoute(single: boolean) {
  return async (req: NextRequest, { params }: Context) => {
    if (!rustGatewayEnabled()) return new Response(null, { status: 404 });
    const { projectId, tableId } = await params;
    if (!validId(projectId) || (single && !validId(tableId)))
      return badPath('Неверный проект или таблица');
    const method = req.method;
    const version = req.nextUrl.searchParams.getAll('basedOnVersion');
    if (method === 'DELETE' && (version.length !== 1 || !validId(version[0])))
      return badPath('Укажите версию таблицы');
    const body = method === 'POST' || method === 'PUT' ? await readRustSaveBody(req) : undefined;
    if (body instanceof Response) return body;
    const session = await requestWithRustSession(req, async (token) => {
      const headers = { Authorization: `Bearer ${token}` };
      const path = `/editor/projects/${projectId}/data-tables` as const;
      if (!single) return fetchRust(path, { headers, method, body });
      const query = method === 'DELETE' ? `?basedOnVersion=${version[0]}` : '';
      return fetchProjectTable(Number(projectId), Number(tableId), query, token, method, body);
    });
    const response = rustSessionResponse(req, session);
    if (method === 'POST' && response.status === 201) {
      const id = session.upstream.headers
        .get('Location')
        ?.match(/^\/api\/v1\/editor\/data-tables\/(\d+)$/)?.[1];
      if (validId(id)) response.headers.set('Location', `/api/editor/rust/data/${projectId}/${id}`);
    }
    return response;
  };
}

export async function fetchProjectTable(
  projectId: number,
  tableId: number,
  suffix: string,
  token: string,
  method: string,
  body?: string,
) {
  const headers = { Authorization: 'Bearer ' + token };
  // В шлюзе ID таблицы глобальный. Не допускаем действия над таблицей другого проекта.
  const list = await fetchRust(`/editor/projects/${projectId}/data-tables`, { headers });
  if (!list.ok) return list;
  const data: DataTableList | null = await list.json().catch(() => null);
  if (!Array.isArray(data?.items))
    return Response.json({ message: 'Неверный список таблиц' }, { status: 502 });
  if (!data.items.some((item) => item?.id === tableId))
    return Response.json({ message: 'В проекте нет этой таблицы' }, { status: 404 });

  return fetchRust(`/editor/data-tables/${tableId}${suffix}`, { headers, method, body });
}
