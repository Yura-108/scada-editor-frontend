import { NextRequest } from 'next/server';
import { PROBLEM_TYPE_PREFIX } from '@/shared/contracts/rust/constants';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as sites } from '@/app/api/device/site/route';
import { GET as children } from '@/app/api/device/hierarchy/route';
import { GET as subtree } from '@/app/api/device/fullHierarchy/route';
import { GET as types } from '@/app/api/device/param/layout/route';
import { GET as templates } from '@/app/api/device/template/route';
import { POST as createNode } from '@/app/api/device/route';
import { DELETE as deleteNode } from '@/app/api/device/[id]/route';
import { POST as createParam, PATCH as updateParams } from '@/app/api/device/param/route';
import { DELETE as deleteParam } from '@/app/api/device/param/[id]/route';
import { POST as lock } from '@/app/api/lock/route';
import { POST as unlock } from '@/app/api/unlock/route';
import { GET as journal, POST as undo } from '@/app/api/logs/route';
import { GET as batch, POST as undoBatch } from '@/app/api/logs/batch/[batchId]/route';
import { POST as importCatalog } from '@/app/api/device/import/route';
import { DELETE as deleteImport } from '@/app/api/device/import/[site]/[project]/route';
import { GET as exportCatalog } from '@/app/api/device/export/gateway/route';
import { POST as resync } from '@/app/api/device/tag-settings/resync/route';
import { undoLogRequest } from '@/modules/logs/api/logs';
import { DeviceCascadeRequired, deleteDeviceRequest } from '@/core/devices/api/devicesApi';
import { treeSearch } from '@/core/devices/lib/treeSearch';

const { cookieStore } = vi.hoisted(() => ({ cookieStore: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: cookieStore }) }));

const fetchMock = vi.fn<typeof fetch>();
const origin = 'https://frontend.test';
const gateway = 'https://rust-gateway.test';
const batchId = '6f1c2a4e-8b3d-4c5f-9a7e-2d1b0c3e4f5a';
const channelPath = 'БН1.Цех.Насос';
const param = {
  id: 11,
  typeId: 3,
  name: 'Период',
  kind: 'input',
  valueType: 'int',
  value: '5000',
};
const node = { id: 25, path: channelPath, params: [param] };
const ctx = (params: Record<string, string> = {}) => ({ params: Promise.resolve(params) });
const req = (path: string, method = 'GET', body?: unknown, headers?: HeadersInit) => {
  const requestHeaders = new Headers(headers);
  requestHeaders.set('Cookie', 'rust_access_token=catalog-access');
  if (body !== undefined) requestHeaders.set('Content-Type', 'application/json');
  return new NextRequest(origin + path, {
    method,
    headers: requestHeaders,
    body: JSON.stringify(body),
  });
};
const upstream = (index = 0) => {
  const [url, options] = fetchMock.mock.calls[index];
  return { url: new URL(String(url)), options };
};

beforeEach(() => {
  vi.stubEnv('RUST_GATEWAY_URL', gateway);
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Каталог и справочники Rust', () => {
  it('преобразует список площадок, уровни дерева, типы и шаблоны', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ sites: ['БН1'] }))
      .mockResolvedValueOnce(Response.json({ nodes: [node] }))
      .mockResolvedValueOnce(Response.json({ nodes: [node] }))
      .mockResolvedValueOnce(
        Response.json({ types: [{ id: 3, name: 'Период', kind: 'input', valueType: 'int' }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ templates: [{ id: 8, name: 'Канал', typeIds: [3] }] }),
      );
    expect(await (await sites(req('/api/device/site'), ctx())).json()).toEqual(['БН1']);
    expect(
      await (await children(req('/api/device/hierarchy?site=БН1'), ctx())).json(),
    ).toMatchObject({
      nodes: [{ key: channelPath }],
      params: [{ key: '11', parentKey: channelPath, valueType: 'int', value: '5000' }],
    });
    await subtree(req('/api/device/fullHierarchy?project=БН1.Цех'), ctx());
    expect(upstream(1).url.searchParams.get('depth')).toBe('children');
    expect(upstream(2).url.searchParams.get('depth')).toBe('subtree');
    expect(upstream(2).url.searchParams.get('root')).toBe('БН1.Цех');
    expect(new Headers(upstream().options?.headers).get('authorization')).toBe(
      'Bearer catalog-access',
    );
    expect(await (await types(req('/api/device/param/layout'), ctx())).json()).toEqual({
      descriptions: [{ id: '3', name: 'Период', type: 'input', valueType: 'int' }],
    });
    expect(await (await templates(req('/api/device/template'), ctx())).json()).toEqual({
      templates: [{ key: 8, value: 'Канал' }],
    });
  });

  it('создаёт узел с шаблоном и передаёт флаг cascade только после подтверждения клиента', async () => {
    const problem = { code: 'conflict', detail: 'У узла 4 потомка' };
    fetchMock
      .mockResolvedValueOnce(Response.json({ node, batchId }, { status: 201 }))
      .mockResolvedValueOnce(
        Response.json(problem, {
          status: 409,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const response = await createNode(
      req('/api/device', 'POST', {
        idNode: 'Насос',
        parentKey: 'БН1.Цех',
        type: 8,
      }),
      ctx(),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ nodeDTO: { key: channelPath }, batchId });
    expect(JSON.parse(String(upstream().options?.body))).toEqual({
      name: 'Насос',
      parent: 'БН1.Цех',
      templateId: 8,
    });
    const first = await deleteNode(req('/api/device/node', 'DELETE'), ctx({ id: channelPath }));
    expect(first.status).toBe(409);
    expect(await first.json()).toEqual(problem);
    const second = await deleteNode(
      req('/api/device/node?cascade=true', 'DELETE'),
      ctx({ id: channelPath }),
    );
    expect(second.status).toBe(204);
    expect(decodeURIComponent(upstream(2).url.pathname)).toBe(
      '/api/v1/channel/nodes/' + channelPath,
    );
    expect(upstream(1).url.search).toBe('');
    expect(upstream(2).url.search).toBe('?cascade=true');
  });

  it('создаёт параметр и отправляет все изменения одним PATCH', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(param, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ params: [{ ...param, value: '3' }], batchId }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const result = await createParam(
      req('/api/device/param', 'POST', {
        id: 3,
        parentKey: channelPath,
        value: '5000',
      }),
      ctx(),
    );
    expect(await result.json()).toMatchObject({ key: '11', parentKey: channelPath });
    const updated = await updateParams(
      req('/api/device/param', 'PATCH', {
        value: [
          { key: '11', value: '3' },
          { key: '12', value: '4' },
        ],
      }),
      ctx(),
    );
    expect(JSON.parse(String(upstream(1).options?.body))).toEqual({
      items: [
        { id: 11, value: '3' },
        { id: 12, value: '4' },
      ],
    });
    expect(await updated.json()).toEqual({ value: [{ key: '11', value: '3' }], batchId });
    expect(
      (await deleteParam(req('/api/device/param/11', 'DELETE'), ctx({ id: '11' }))).status,
    ).toBe(204);
    expect(upstream(2).url.pathname).toBe('/api/v1/channel/params/11');
  });

  it('сохраняет частичный результат захвата и использует DELETE для снятия блокировки', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ paths: [channelPath] }))
      .mockResolvedValueOnce(Response.json({ paths: [channelPath] }));
    expect(
      await (await lock(req('/api/lock', 'POST', [channelPath, 'A.B']), ctx())).json(),
    ).toEqual([channelPath]);
    expect(await (await unlock(req('/api/unlock', 'POST', [channelPath]), ctx())).json()).toEqual([
      channelPath,
    ]);
    expect(upstream(0).options?.method).toBe('POST');
    expect(upstream(1).options?.method).toBe('DELETE');
    expect(upstream(1).url.pathname).toBe('/api/v1/channel/locks');
    expect(JSON.parse(String(upstream(1).options?.body))).toEqual({ paths: [channelPath] });
  });

  it('не передаёт запрос записи с другого origin', async () => {
    const denied = await lock(
      req('/api/lock', 'POST', [channelPath], { Origin: 'https://another.test' }),
      ctx(),
    );
    expect(denied.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Журнал Rust', () => {
  it('передаёт RFC 3339 и показывает путь, а не выдуманные снимки', async () => {
    const entry = {
      id: 91,
      userId: 2,
      login: 'test',
      command: 'UNDO_DELETE_PARAM',
      path: channelPath,
      batchId,
      sequence: 1,
      undoes: 89,
      createdAt: '2026-12-11T12:00:00Z',
    };
    fetchMock
      .mockResolvedValueOnce(Response.json({ entries: [entry] }))
      .mockResolvedValueOnce(Response.json({ entries: [entry] }));
    const response = await journal(
      req('/api/logs?from=2026-12-11T12:00:00&to=2026-12-11T13:00:00'),
      ctx(),
    );
    expect(upstream().url.searchParams.get('from')).toBe('2026-12-11T12:00:00.000Z');
    expect(await response.json()).toMatchObject([
      {
        userName: 'test',
        commandType: 'UNDO_DELETE_PARAM',
        path: channelPath,
        payload: null,
        undoPayload: null,
        undoes: 89,
      },
    ]);
    expect((await batch(req('/api/logs/batch/x'), ctx({ batchId }))).status).toBe(200);
    expect(upstream(1).url.pathname).toBe('/api/v1/channel/journal/batches/' + batchId);
  });

  it('передаёт неотменённые записи и отменяет пачку атомарным вызовом', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ failed: [93] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const response = await undo(req('/api/logs', 'POST', [91, 93]), ctx());
    expect(await response.json()).toEqual({ failed: [93] });
    expect(JSON.parse(String(upstream().options?.body))).toEqual({ ids: [91, 93] });
    expect((await undoBatch(req('/api/logs/batch/x', 'POST'), ctx({ batchId }))).status).toBe(204);
    expect(upstream(1).url.pathname).toBe('/api/v1/channel/undo/batches/' + batchId);
    expect((await batch(req('/api/logs/batch/x'), ctx({ batchId: 'invalid' }))).status).toBe(400);
  });

  it('не считает ответ 200 с failed успешной отменой в клиенте', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ failed: [91] }));
    await expect(
      undoLogRequest({
        id: 91,
        backend: 'rust',
        userName: 'test',
        entityType: 'PARAM',
        entityId: null,
        commandType: 'UPDATE_PARAM',
        path: channelPath,
        createdAt: '2026-12-11T12:00:00Z',
        payload: null,
        undoPayload: null,
      }),
    ).rejects.toThrow('Запись не отменена');
  });

  it('распознаёт отказ в каскадном удалении, чтобы интерфейс спросил подтверждение', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { type: PROBLEM_TYPE_PREFIX + 'conflict', code: 'conflict', detail: '4 потомка' },
        { status: 409 },
      ),
    );
    await expect(deleteDeviceRequest(channelPath)).rejects.toBeInstanceOf(DeviceCascadeRequired);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('Импорт, экспорт и служебные операции', () => {
  it('передаёт multipart с исходным boundary и всеми файлами', async () => {
    const form = new FormData();
    form.set('site', 'БН1');
    form.set('project', 'Цех');
    form.set('file', new File(['test cdbx'], 'test.cdbx'));
    form.set('io', new File(['io'], 'test.io'));
    form.set('objects', new File(['objects'], 'test.objects'));
    fetchMock.mockResolvedValueOnce(Response.json({ root: 'БН1.Цех' }, { status: 201 }));
    const response = await importCatalog(
      new NextRequest(origin + '/api/device/import', {
        method: 'POST',
        body: form,
        headers: { Cookie: 'rust_access_token=catalog-access' },
      }),
      ctx(),
    );
    expect(response.status).toBe(201);
    const { url, options } = upstream();
    expect(url.pathname).toBe('/api/v1/channel/import/cdbx');
    const forwarded = await new Request(url, options).formData();
    expect(forwarded.get('site')).toBe('БН1');
    for (const [field, content] of [
      ['file', 'test cdbx'],
      ['io', 'io'],
      ['objects', 'objects'],
    ]) {
      expect(await (forwarded.get(field) as File).text()).toBe(content);
    }
  });

  it('отклоняет слишком большой импорт до отправки файла', async () => {
    const response = await importCatalog(
      new NextRequest(origin + '/api/device/import', {
        method: 'POST',
        body: 'test',
        headers: {
          Cookie: 'rust_access_token=catalog-access',
          'Content-Type': 'multipart/form-data; boundary=example',
          'Content-Length': String(32 * 1024 * 1024 + 1),
        },
      }),
      ctx(),
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({
      code: 'payload_too_large',
      limitBytes: 33554432,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('сохраняет текст экспорта, удаляет импорт и передаёт статус постановки resync в очередь', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response('controllers:\n', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    const query = new URLSearchParams({
      root: 'БН1.Цех',
      controllerId: 'PLC_1',
      endpoint: 'tcp://plc:502',
    });
    const exported = await exportCatalog(req('/api/device/export/gateway?' + query), ctx());
    expect(await exported.text()).toBe('controllers:\n');
    expect(exported.headers.get('content-type')).toContain('text/plain');
    expect(upstream(0).url.searchParams.get('endpoint')).toBe('tcp://plc:502');
    expect(
      (
        await deleteImport(
          req('/api/device/import/x/y', 'DELETE'),
          ctx({ site: 'БН1', project: 'Цех' }),
        )
      ).status,
    ).toBe(204);
    expect(decodeURIComponent(upstream(1).url.pathname)).toBe('/api/v1/channel/import/БН1/Цех');
    expect((await resync(req('/api/device/tag-settings/resync', 'POST'), ctx())).status).toBe(202);
    expect(upstream(2).url.pathname).toBe('/api/v1/channel/tag-settings/resync');
  });
});

it('в Java сохраняет прежний маршрут списка площадок и массив в ответе', async () => {
  vi.stubEnv('RUST_GATEWAY_URL', '');
  const claims = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString(
    'base64url',
  );
  cookieStore.mockImplementation((name: string) =>
    name === 'access_token' ? { value: `test.${claims}.signature` } : undefined,
  );
  fetchMock.mockResolvedValueOnce(Response.json(['Старая площадка']));
  const response = await sites(req('/api/device/site'), ctx());
  expect(await response.json()).toEqual(['Старая площадка']);
  expect(upstream().url.pathname).toBe('/api/channel/node/sites');
});

it('для блокировки включает только выбранную ветку по границе сегмента', () => {
  const keys = ['БН1.Цех', 'БН1.Цех.Канал', 'БН1.Цех2', 'БН1.Цех2.Канал'];
  expect(
    treeSearch(
      'БН1.Цех',
      keys.map((key) => ({ key, title: '', parentKey: '' })),
    ),
  ).toEqual(['БН1.Цех', 'БН1.Цех.Канал']);
});
