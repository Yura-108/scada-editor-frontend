import { NextResponse, type NextRequest } from 'next/server';
import { rustMutationAllowed } from '@/server/auth/rustAuthRoutes';
import {
  finishRustSession,
  requestWithRustSession,
  rustSessionResponse,
} from '@/server/auth/rustSession';
import { badPath, parseId } from './editorHistoryProxy';
import { fetchRust, rustGatewayEnabled } from './rustGateway';
import { readRustSaveBody } from './rustSaveBody';

type Params = Record<string, string>;
const positive = (value: string | undefined) => {
  const id = parseId(value);
  return id !== null && id > 0 ? id : null;
};

async function proxy(request: NextRequest, path: `/editor/${string}`, creates = false) {
  if (!rustGatewayEnabled()) return new NextResponse(null, { status: 404 });
  const method = request.method;
  if (method !== 'GET' && !rustMutationAllowed(request)) {
    return NextResponse.json({ message: 'Запрос с другого сайта запрещён' }, { status: 403 });
  }
  let body: string | undefined;
  if (method === 'PUT' || (method === 'POST' && !path.endsWith('/restore'))) {
    const input = await readRustSaveBody(request);
    if (typeof input !== 'string') return input;
    body = input;
  }
  const result = await requestWithRustSession(request, (token) =>
    fetchRust(path, { method, body, headers: { Authorization: `Bearer ${token}` } }),
  );
  if (!creates || !result.upstream.ok) return rustSessionResponse(request, result);
  const id = result.upstream.headers
    .get('Location')
    ?.match(/^\/api\/v1\/editor\/templates\/([1-9]\d*)$/)?.[1];
  if (positive(id) === null) {
    return finishRustSession(
      request,
      NextResponse.json(
        { message: 'Шлюз подтвердил создание шаблона. Обновите список шаблонов.' },
        { status: 502 },
      ),
      result,
    );
  }
  const response = rustSessionResponse(request, result);
  response.headers.set('Location', `/api/editor/rust/templates/${id}`);
  return response;
}

export function proxyRustTemplateList(request: NextRequest) {
  const create = request.method === 'POST';
  const groups = request.nextUrl.searchParams.getAll('group');
  if (create && groups.length > 1) return badPath('Укажите одну группу');
  const query = create && groups.length ? '?' + new URLSearchParams({ group: groups[0] }) : '';
  return proxy(request, `/editor/templates${query}`, create);
}

export function proxyRustTemplateGroup(request: NextRequest) {
  return proxy(request, '/editor/templates/group');
}

export async function proxyRustTemplate(
  request: NextRequest,
  { params }: { params: Promise<Params> },
  action?: 'versions' | 'at' | 'restore',
) {
  const values = await params;
  const id = positive(values.id);
  if (id === null) return badPath('Неверный ID шаблона');
  const search = request.nextUrl.searchParams;
  const base = `/editor/templates/${id}` as const;
  if (request.method === 'DELETE') {
    const version = positive(search.get('basedOnVersion') ?? undefined);
    if (version === null) return badPath('Укажите версию шаблона');
    return proxy(request, `${base}?basedOnVersion=${version}`);
  }
  if (action === 'restore') {
    const version = positive(values.version);
    if (version === null) return badPath('Неверный номер версии шаблона');
    return proxy(request, `${base}/versions/${version}/restore`);
  }
  if (action === 'at') {
    const time = search.get('time');
    if (!time || !/(Z|[+-]\d{2}:\d{2})$/.test(time) || !Number.isFinite(Date.parse(time)))
      return badPath('Укажите дату, время и пояс');
    return proxy(request, `${base}/at?${new URLSearchParams({ time })}`);
  }
  if (action === 'versions') {
    const query = new URLSearchParams();
    for (const key of ['kind', 'from', 'to', 'beforeVersion', 'limit']) {
      for (const value of search.getAll(key)) query.append(key, value);
    }
    return proxy(request, `${base}/versions?${query}`);
  }
  return proxy(request, base);
}

export async function proxyRustProjectTemplateAction(
  request: NextRequest,
  { params }: { params: Promise<Params> },
  action: 'upgrade' | 'autobind',
) {
  const values = await params;
  const project = positive(values.projectId);
  if (project === null) return badPath('Неверный ID проекта');
  if (action === 'autobind') return proxy(request, `/editor/projects/${project}/autobind`);
  const template = positive(values.id);
  if (template === null) return badPath('Неверный ID шаблона');
  return proxy(request, `/editor/projects/${project}/templates/${template}/upgrade`);
}
