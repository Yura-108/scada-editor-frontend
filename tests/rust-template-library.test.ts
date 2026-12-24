import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as moveTemplates } from '@/app/api/editor/rust/templates/group/route';
import { POST as createTemplate } from '@/app/api/editor/rust/templates/route';
import {
  DELETE as deleteTemplate,
  PUT as saveTemplate,
} from '@/app/api/editor/rust/templates/[id]/route';
import { GET as versions } from '@/app/api/editor/rust/templates/[id]/versions/route';
import { POST as restore } from '@/app/api/editor/rust/templates/[id]/versions/[version]/restore/route';
import { POST as upgrade } from '@/app/api/editor/rust/projects/[projectId]/templates/[id]/upgrade/route';
import { POST as autobind } from '@/app/api/editor/rust/projects/[projectId]/autobind/route';

const gateway = 'https://gateway.test/api/v1/editor';
const upstream = vi.fn<typeof fetch>();
const context = { params: Promise.resolve({ id: '8', projectId: '7', version: '3' }) };
function req(method: string, path = '', body?: unknown, origin = 'https://frontend.test') {
  return new NextRequest(`https://frontend.test/api/editor/rust/templates${path}`, {
    method,
    headers: {
      cookie: 'rust_access_token=editor',
      origin,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  upstream.mockReset();
  vi.stubGlobal('fetch', upstream);
  vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Rust библиотека и операции проекта', () => {
  it('пробрасывает документ при создании и переводит Location на BFF', async () => {
    const template = { v: 1, name: 'Клапан', params: [] };
    upstream.mockResolvedValueOnce(
      Response.json(
        { version: { versionNo: 1 } },
        { status: 201, headers: { Location: '/api/v1/editor/templates/8' } },
      ),
    );
    const response = await createTemplate(req('POST', '', template));
    expect(response.status).toBe(201);
    expect(response.headers.get('Location')).toBe('/api/editor/rust/templates/8');
    expect(upstream).toHaveBeenCalledWith(
      `${gateway}/templates`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify(template) }),
    );
  });
  it('передаёт при создании только group, сохраняя спецсимволы и исходный документ', async () => {
    const body = { name: 'Насос', v: 1 };
    const query = new URLSearchParams({ group: 'Мойка & CIP+1' });
    upstream.mockResolvedValueOnce(
      Response.json({}, { status: 201, headers: { Location: '/api/v1/editor/templates/7' } }),
    );
    const result = await createTemplate(req('POST', '?' + query + '&extra=1', body));
    expect(result.status).toBe(201);
    expect(upstream).toHaveBeenCalledWith(
      gateway + '/templates?' + query,
      expect.objectContaining({ body: JSON.stringify(body) }),
    );
    expect((await createTemplate(req('POST', '?group=a&group=b', body))).status).toBe(400);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it('передаёт перенос без версии и Location, сохраняет 204, 403 и 404', async () => {
    const input = { templates: [7, 8], group: 'Арматура' };
    expect((await moveTemplates(req('POST', '/group', input, 'https://other.test'))).status).toBe(
      403,
    );
    expect(upstream).not.toHaveBeenCalled();
    for (const status of [204, 403, 404]) {
      upstream.mockResolvedValueOnce(new Response(null, { status }));
      const result = await moveTemplates(req('POST', '/group', input));
      expect(result.status).toBe(status);
      expect(upstream).toHaveBeenLastCalledWith(
        gateway + '/templates/group',
        expect.objectContaining({ method: 'POST', body: JSON.stringify(input) }),
      );
    }
  });
  it('передаёт базовую версию при сохранении и удалении', async () => {
    const body = { document: { v: 1 }, basedOnVersion: 4, saveKind: 'manual' };
    upstream
      .mockResolvedValueOnce(Response.json({ version: { versionNo: 5 } }))
      .mockResolvedValueOnce(Response.json({ code: 'version_mismatch' }, { status: 409 }));
    expect((await saveTemplate(req('PUT', '/8', body), context)).status).toBe(200);
    expect((await deleteTemplate(req('DELETE', '/8'), context)).status).toBe(400);
    expect((await deleteTemplate(req('DELETE', '/8?basedOnVersion=4'), context)).status).toBe(409);
    expect(
      upstream.mock.calls.map(([url, options]) => [url, options?.method, options?.body]),
    ).toEqual([
      [`${gateway}/templates/8`, 'PUT', JSON.stringify(body)],
      [`${gateway}/templates/8?basedOnVersion=4`, 'DELETE', undefined],
    ]);
  });
  it('передаёт курсор и повторяемые виды, восстановление отправляет POST без тела', async () => {
    upstream
      .mockResolvedValueOnce(Response.json({ items: [] }))
      .mockResolvedValueOnce(Response.json({ version: { versionNo: 5, restoredFrom: 3 } }));
    await versions(
      req('GET', '/8/versions?kind=manual&kind=system&beforeVersion=4&ignored=1'),
      context,
    );
    await restore(req('POST', '/8/versions/3/restore'), context);
    const [list, restored] = upstream.mock.calls;
    expect(String(list[0])).toBe(
      `${gateway}/templates/8/versions?kind=manual&kind=system&beforeVersion=4`,
    );
    expect(restored).toEqual([
      `${gateway}/templates/8/versions/3/restore`,
      expect.objectContaining({ method: 'POST', body: undefined }),
    ]);
  });
  it('сохраняет список сцен, camelCase корня и отчёты, блокирует запрос другого сайта', async () => {
    const update = { toVersion: 3, scenes: [12, 13] };
    const bind = { channelRoot: 'BN1.CIP' };
    expect((await upgrade(req('POST', '', update, 'https://other.test'), context)).status).toBe(
      403,
    );
    expect(upstream).not.toHaveBeenCalled();
    const report = {
      scenes: [{ id: 12, name: 'Сцена', versionNo: 9, instances: 2 }],
      droppedArgs: [],
      skipped: [
        { id: 13, name: 'Мойка', errors: [{ field: 'root', message: 'Нет версии шаблона' }] },
      ],
    };
    upstream
      .mockResolvedValueOnce(Response.json(report))
      .mockResolvedValueOnce(Response.json({ kept: [{ sceneId: 12 }] }));
    expect(await (await upgrade(req('POST', '', update), context)).json()).toEqual(report);
    expect(await (await autobind(req('POST', '', bind), context)).json()).toEqual({
      kept: [{ sceneId: 12 }],
    });
    expect(upstream.mock.calls.map(([url, options]) => [url, options?.body])).toEqual([
      [`${gateway}/projects/7/templates/8/upgrade`, JSON.stringify(update)],
      [`${gateway}/projects/7/autobind`, JSON.stringify(bind)],
    ]);
  });
});
