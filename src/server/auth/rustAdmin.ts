import { rustPayloadTooLarge } from '@/server/proxy/rustPayload';
import { NextRequest, NextResponse } from 'next/server';
import { rustMutationAllowed } from './rustAuthRoutes';
import { finishRustSession, requestWithRustSession, rustSessionResponse } from './rustSession';
import { fetchRust } from '@/server/proxy/rustGateway';
import { REQUEST_BODY_LIMIT_BYTES } from '@/shared/contracts/rust/constants';
import type { BranchList, UserList, UserProjects, UserSummary } from '@/shared/contracts/rust';

const routes = [
  /^GET users$/,
  /^POST users$/,
  /^(PUT|DELETE) users\/[1-9]\d*$/,
  /^PUT users\/[1-9]\d*\/password$/,
  /^POST users\/[1-9]\d*\/revoke-sessions$/,
  /^GET users\/[1-9]\d*\/projects$/,
  /^PUT users\/[1-9]\d*\/projects\/[1-9]\d*$/,
  /^(GET|PUT) projects\/[1-9]\d*\/branches$/,
  /^POST resync$/,
];

const error = (status: number, message: string) =>
  NextResponse.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function rustAdmin(
  request: NextRequest,
  { params }: { params: Promise<Record<string, string | string[]>> },
) {
  const { path } = await params;
  if (!Array.isArray(path) || !path.every((s) => /^[a-z0-9-]+$/.test(s)))
    return error(400, 'Недопустимый путь');
  const route = path.join('/');
  if (!routes.some((pattern) => pattern.test(request.method + ' ' + route)))
    return error(404, 'Неизвестная операция');
  return send(request, `/auth/admin/${route}`);
}

export function rustPassword(request: NextRequest) {
  return send(request, '/auth/me/password');
}

function user({ userId, login, admin, enabled, templateLibrary }: UserSummary) {
  if (
    !Number.isSafeInteger(userId) ||
    typeof login !== 'string' ||
    typeof admin !== 'boolean' ||
    typeof enabled !== 'boolean' ||
    typeof templateLibrary !== 'boolean'
  )
    throw new Error();
  return { id: userId, login, admin, enabled, templateLibrary };
}

// Приводим только успешные ответы к формату форм администрирования. Ошибки сохраняют problem+json.
function adapt(path: string, method: string, data: unknown) {
  if (path.endsWith('/branches')) {
    const { branches } = data as BranchList;
    if (!Array.isArray(branches) || !branches.every((b) => typeof b === 'string'))
      throw new Error();
    return branches;
  }
  if (path.endsWith('/projects')) {
    return Object.fromEntries(
      (data as UserProjects).projects.map(({ projectId, view, operate, edit, level }) => {
        if (
          !Number.isSafeInteger(projectId) ||
          typeof view !== 'boolean' ||
          typeof operate !== 'boolean' ||
          typeof edit !== 'boolean' ||
          !Number.isInteger(level)
        )
          throw new Error();
        return [projectId, { view, operate, edit, level: operate ? level : null }];
      }),
    );
  }
  if (path.endsWith('/users') && method === 'GET') return (data as UserList).users.map(user);
  return user(data as UserSummary);
}

async function send(request: NextRequest, path: `/auth/${string}`) {
  const { method } = request;
  if (method !== 'GET' && !rustMutationAllowed(request))
    return error(403, 'Запрос с другого сайта запрещён');
  let body: string | undefined;
  if (method === 'PUT' || (method === 'POST' && path.endsWith('/users'))) {
    if (
      request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
    )
      return error(415, 'Ожидается JSON');
    if (Number(request.headers.get('Content-Length')) > REQUEST_BODY_LIMIT_BYTES)
      return rustPayloadTooLarge(REQUEST_BODY_LIMIT_BYTES);
    const raw = await request.arrayBuffer().catch(() => null);
    if (!raw) return error(400, 'Не удалось прочитать запрос');
    if (raw.byteLength > REQUEST_BODY_LIMIT_BYTES)
      return rustPayloadTooLarge(REQUEST_BODY_LIMIT_BYTES);
    try {
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
      if (path.endsWith('/branches')) {
        if (!Array.isArray(data)) return error(400, 'Ожидается список веток');
        body = JSON.stringify({ branches: data } satisfies BranchList);
      } else {
        if (!data || typeof data !== 'object' || Array.isArray(data))
          return error(400, 'Ожидается объект JSON');
        if (path.includes('/projects/') && data.operate === false) data.level = 1;
        body = JSON.stringify(data);
      }
    } catch {
      return error(400, 'Некорректный JSON');
    }
  }
  const session = await requestWithRustSession(request, (token) =>
    fetchRust(path, { method, headers: { Authorization: `Bearer ${token}` }, body }),
  );
  const { upstream } = session;
  if (!upstream.ok) return rustSessionResponse(request, session);
  if (upstream.status === 204) {
    if (path === '/auth/me/password')
      return finishRustSession(
        request,
        new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } }),
        { clear: true },
      );
    return rustSessionResponse(request, session);
  }
  let response;
  try {
    response = NextResponse.json(adapt(path, method, await upstream.json()), {
      status: upstream.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    response = error(502, 'Сервис пользователей вернул некорректный ответ');
  }
  return finishRustSession(request, response, session);
}
