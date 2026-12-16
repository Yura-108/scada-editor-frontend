import { NextResponse, type NextRequest } from 'next/server';
import type { NodeView } from '@/shared/contracts/rust/NodeView';
import type { ParamView } from '@/shared/contracts/rust/ParamView';
import type { ParamType } from '@/shared/contracts/rust/ParamType';
import type { Template } from '@/shared/contracts/rust/Template';
import type { CreateNodeResult } from '@/shared/contracts/rust/CreateNodeResult';
import { badPath, parsePathSegment } from './editorHistoryProxy';
import {
  asPositiveId,
  asRecord,
  proxyRustChannel,
  readChannelList,
  rustChannelWriteDenied,
} from './rustChannelProxy';

const CHANNEL_PATH_LIMIT = 1000;
const MUTATION_LIST_LIMIT = 1000;

type Params = { params: Promise<Record<string, string | string[]>> };

function catalogParam(param: ParamView, parentKey: string) {
  return {
    key: String(param.id),
    parentKey,
    name: param.name,
    type: param.kind,
    valueType: param.valueType,
    value: param.value,
  };
}

function catalogNode(path: string) {
  const separator = path.lastIndexOf('.');
  return {
    key: path,
    title: path.slice(separator + 1),
    parentKey: path.slice(0, Math.max(separator, 0)),
  };
}

export const rustCatalogSites = (request: NextRequest) =>
  proxyRustChannel(request, '/sites', {}, (body) => readChannelList<string>(body, 'sites'));

async function rustCatalogHierarchy(request: NextRequest, rootKey: 'site' | 'project') {
  const root = request.nextUrl.searchParams.get(rootKey);
  if (!root || root.length > CHANNEL_PATH_LIMIT) return badPath('Укажите корень каталога');
  const query = new URLSearchParams({ root, depth: rootKey === 'site' ? 'children' : 'subtree' });
  return proxyRustChannel(request, `/nodes?${query}`, {}, (body) => {
    const nodes = readChannelList<NodeView>(body, 'nodes');
    return {
      nodes: nodes.map((node) => ({ key: node.path })),
      params: nodes.flatMap((node) => node.params.map((param) => catalogParam(param, node.path))),
    };
  });
}

export const rustCatalogProjects = (request: NextRequest) => rustCatalogHierarchy(request, 'site');
export const rustCatalogTree = (request: NextRequest) => rustCatalogHierarchy(request, 'project');

export const rustCatalogParamTypes = (request: NextRequest) =>
  proxyRustChannel(request, '/param-types', {}, (body) => ({
    descriptions: readChannelList<ParamType>(body, 'types').map((type) => ({
      id: String(type.id),
      name: type.name,
      type: type.kind,
      valueType: type.valueType,
    })),
  }));

export const rustCatalogTemplates = (request: NextRequest) =>
  proxyRustChannel(request, '/templates', {}, (body) => ({
    templates: readChannelList<Template>(body, 'templates').map((template) => ({
      key: template.id,
      value: template.name,
    })),
  }));

export async function rustCatalogCreateNode(request: NextRequest) {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const body = asRecord(await request.json().catch(() => null));
  if (!body || typeof body.idNode !== 'string' || typeof body.parentKey !== 'string') {
    return badPath('Укажите имя и родительский путь узла');
  }
  const templateId = asPositiveId(body.type);
  if (body.type !== 0 && templateId === undefined) return badPath('Неверный шаблон узла');

  return proxyRustChannel(
    request,
    '/nodes',
    {
      method: 'POST',
      body: JSON.stringify({ parent: body.parentKey || undefined, name: body.idNode, templateId }),
    },
    (data) => {
      const { node, batchId } = data as CreateNodeResult;
      return {
        nodeDTO: catalogNode(node.path),
        params: node.params.map((param) => catalogParam(param, node.path)),
        batchId,
      };
    },
  );
}

export async function rustCatalogDeleteNode(request: NextRequest, { params }: Params) {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const path = parsePathSegment((await params).id, CHANNEL_PATH_LIMIT);
  if (path === null) return badPath('Неверный путь узла');
  const suffix = request.nextUrl.searchParams.get('cascade') === 'true' ? '?cascade=true' : '';
  return proxyRustChannel(request, `/nodes/${path}${suffix}`, { method: 'DELETE' });
}

export async function rustCatalogCreateParam(request: NextRequest) {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const body = asRecord(await request.json().catch(() => null));
  const typeId = asPositiveId(body?.id);
  if (!typeId || typeof body?.parentKey !== 'string' || typeof body.value !== 'string') {
    return badPath('Укажите тип, путь и значение параметра');
  }
  const nodePath = body.parentKey;
  return proxyRustChannel(
    request,
    '/params',
    {
      method: 'POST',
      body: JSON.stringify({ typeId, nodePath, value: body.value }),
    },
    (data) => catalogParam(data as ParamView, nodePath),
  );
}

function readParamUpdate(value: unknown) {
  const item = asRecord(value);
  const id = asPositiveId(item?.key);
  return id && typeof item?.value === 'string' ? { id, value: item.value } : null;
}

export async function rustCatalogUpdateParams(request: NextRequest) {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const body = asRecord(await request.json().catch(() => null));
  if (
    !Array.isArray(body?.value) ||
    body.value.length < 1 ||
    body.value.length > MUTATION_LIST_LIMIT
  ) {
    return badPath('Укажите от 1 до 1000 параметров для сохранения');
  }
  const items = body.value.map(readParamUpdate);
  if (items.some((item) => item === null))
    return badPath('Неверный идентификатор или значение параметра');

  return proxyRustChannel(
    request,
    '/params',
    {
      method: 'PATCH',
      body: JSON.stringify({ items }),
    },
    (data) => ({
      value: readChannelList<ParamView>(data, 'params').map(({ id, value }) => ({
        key: String(id),
        value,
      })),
      batchId: asRecord(data)?.batchId,
    }),
  );
}

export async function rustCatalogDeleteParam(request: NextRequest, { params }: Params) {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const id = asPositiveId((await params).id);
  if (!id) return badPath('Неверный идентификатор параметра');
  return proxyRustChannel(request, `/params/${id}`, { method: 'DELETE' });
}

async function changeLocks(request: NextRequest, method: 'POST' | 'DELETE') {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const paths: unknown = await request.json().catch(() => null);
  if (
    !Array.isArray(paths) ||
    paths.length > MUTATION_LIST_LIMIT ||
    !paths.every((path) => typeof path === 'string' && path.length > 0)
  ) {
    return badPath('Ожидается список из не более чем 1000 путей');
  }
  if (!paths.length) return NextResponse.json([]);
  return proxyRustChannel(
    request,
    '/locks',
    {
      method,
      body: JSON.stringify({ paths }),
    },
    (data) => readChannelList<string>(data, 'paths'),
  );
}

export const rustCatalogLock = (request: NextRequest) => changeLocks(request, 'POST');
export const rustCatalogUnlock = (request: NextRequest) => changeLocks(request, 'DELETE');
