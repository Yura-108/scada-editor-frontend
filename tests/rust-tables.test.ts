import { NextRequest } from 'next/server';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { GET, PUT, DELETE } from '@/app/api/editor/rust/data/[projectId]/[tableId]/route';
import { POST, GET as list } from '@/app/api/editor/rust/data/[projectId]/route';
import { draftOf, toDocument } from '@/modules/data/lib/rustTable';
import type { DataTableDocument } from '@/shared/contracts/rust';
import { saveTable } from '@/modules/data/api/rustTables';

const gateway = 'https://gateway.test';
const api = gateway + '/api/v1/editor';
const fetchMock = vi.fn<typeof fetch>();
const ctx = { params: Promise.resolve({ projectId: '7', tableId: '3' }) };
const doc: DataTableDocument = {
  v: 1,
  name: 'line',
  columns: [
    { name: 'sp', valueType: 'int', required: true, default: 0 },
    { name: 'label', valueType: 'string', required: false },
    { name: 'modes', valueType: 'json', required: false },
    { name: 'enabled', valueType: 'bool', required: true },
    { name: 'rate', valueType: 'float', required: false },
  ],
  rows: [
    { key: 'A', values: { label: '', modes: [1, false], enabled: false, rate: 2.5 } },
    { key: 'B', values: { sp: 5, enabled: true } },
  ],
};
function req(method: string, query = '', body?: unknown) {
  return new NextRequest('https://frontend.test/api/editor/rust/data/7/3' + query, {
    method,
    headers: { cookie: 'rust_access_token=mock', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('RUST_GATEWAY_URL', gateway);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function membership() {
  fetchMock.mockResolvedValueOnce(Response.json({ items: [{ id: 3 }] }));
}
it('сохраняет типы, порядок строк, пустую строку и отсутствие поля', () => {
  const draft = draftOf(doc);
  expect(JSON.parse(JSON.stringify(toDocument(draft)))).toEqual(doc);
  draft.columns[0].name = 'speed';
  expect(toDocument(draft).rows[1].values).toEqual({ speed: 5, enabled: true });
});
it('проверяет обязательность, типы, имена и ключи', () => {
  const draft = draftOf(doc);
  draft.columns[0].default = '';
  expect(() => toDocument(draft)).toThrow('обязательное');
  draft.rows[0].cells[0] = '"2"';
  expect(() => toDocument(draft)).toThrow('int');
  draft.rows[0].cells[0] = '2.0';
  draft.rows[0].key = 'B';
  expect(() => toDocument(draft)).toThrow('ключ');
  draft.columns[0].name = 'key';
  expect(() => toDocument(draft)).toThrow('Колонка');
});
it('передаёт список и адрес созданной таблицы', async () => {
  membership();
  expect((await list(req('GET'), ctx)).status).toBe(200);
  fetchMock.mockResolvedValueOnce(
    Response.json(
      { document: doc },
      { status: 201, headers: { Location: '/api/v1/editor/data-tables/3' } },
    ),
  );
  const response = await POST(req('POST', '', doc), ctx);
  expect(response.headers.get('Location')).toBe('/api/editor/rust/data/7/3');
  expect(fetchMock).toHaveBeenLastCalledWith(
    api + '/projects/7/data-tables',
    expect.objectContaining({ method: 'POST', body: JSON.stringify(doc) }),
  );
});
it('читает и удаляет таблицу с проверкой версии', async () => {
  membership();
  fetchMock.mockResolvedValueOnce(Response.json({ document: doc }));
  expect(await (await GET(req('GET'), ctx)).json()).toEqual({ document: doc });
  expect((await DELETE(req('DELETE'), ctx)).status).toBe(400);
  membership();
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  expect((await DELETE(req('DELETE', '?basedOnVersion=4'), ctx)).status).toBe(204);
  expect(fetchMock).toHaveBeenLastCalledWith(
    api + '/data-tables/3?basedOnVersion=4',
    expect.objectContaining({ method: 'DELETE' }),
  );
});
it('блокирует запись в чужой проект и маршруты без Rust', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ items: [] }));
  expect((await PUT(req('PUT', '', doc), ctx)).status).toBe(404);
  vi.stubEnv('RUST_GATEWAY_URL', '');
  expect((await GET(req('GET'), ctx)).status).toBe(404);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it('сохраняет документ целиком, не повторяет запись при конфликте', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ code: 'version_mismatch' }, { status: 409 }));
  await expect(saveTable(7, 3, 4, doc)).rejects.toThrow('уже изменена');
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
    document: doc,
    basedOnVersion: 4,
    saveKind: 'manual',
  });
});
it('возвращает путь к ошибочному значению', async () => {
  fetchMock.mockResolvedValueOnce(
    Response.json(
      { code: 'validation_failed', errors: [{ field: 'rows[0].values.sp', message: 'Ошибка' }] },
      { status: 400 },
    ),
  );
  await expect(saveTable(7, null, 0, doc)).rejects.toThrow('rows[0].values.sp');
});
