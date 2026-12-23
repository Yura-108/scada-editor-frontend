import { NextRequest } from 'next/server';
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { POST } from '@/app/api/runtime/rust/projects/[projectId]/values/write/route';
import { writeValues } from '@/modules/monitor/api/rustWrite';
import {
  actionResults,
  ArgumentError,
  choices,
  parseValue,
  resultLabel,
  writable,
} from '@/modules/monitor/model/rustOperator';
import type { MonitorComponent, InspectorObject } from '@/shared/contracts/rust';
const http = vi.fn<typeof fetch>();
const values = [
  { path: 'a', value: 0 },
  { path: 'b', value: false },
];
const results = [
  { path: 'a', status: 'APPLIED', appliedValue: 0 },
  { path: 'b', status: 'NO_CONFIRMATION' },
];
const cookie = 'rust_access_token=opaque';
function call(data: unknown, headers: Record<string, string> = {}, projectId = '7') {
  return POST(
    new NextRequest('https://ui.test/api/runtime/rust/projects/7/values/write', {
      method: 'POST',
      headers: { cookie, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data),
    }),
    { params: Promise.resolve({ projectId }) },
  );
}
beforeEach(() => {
  vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
  vi.stubGlobal('fetch', http.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('передаёт типы и порядок в Rust, различает HTTP 200 и исход каждой записи', async () => {
  http.mockResolvedValueOnce(Response.json({ releaseNo: 4, results }));
  const response = await call({ values });
  expect(http.mock.calls[0][0]).toBe('https://gateway.test/api/v1/runtime/projects/7/values/write');
  const init = http.mock.calls[0][1]!;
  expect(init.method).toBe('POST');
  expect(new Headers(init.headers).get('authorization')).toBe('Bearer opaque');
  expect(JSON.parse(String(init.body))).toEqual({ values });
  http.mockResolvedValueOnce(response);
  const list = await writeValues(7, 4, values);
  expect(resultLabel(list[0])).toContain('Получено 0');
  expect(resultLabel(list[1])).toContain('могла выполниться');
});
it('отклоняет чужой источник, неверный проект и запрос без сеанса', async () => {
  expect((await call({ values }, { origin: 'https://other.test' })).status).toBe(403);
  expect((await call({ values }, {}, '0')).status).toBe(400);
  expect((await call({ values }, { cookie: '' })).status).toBe(401);
  expect((await call({ values }, { 'content-type': 'text/plain' })).status).toBe(415);
  vi.stubEnv('RUST_GATEWAY_URL', '');
  expect((await call({ values })).status).toBe(404);
  expect(http).not.toHaveBeenCalled();
});
it('отклоняет пустые, повторяющиеся, некорректные и слишком большие пакеты целиком', async () => {
  for (const data of [
    [],
    [values[0], values[0]],
    [{ path: 'a', value: null }],
    Array.from({ length: 101 }, (_, i) => ({ path: String(i), value: i })),
  ]) {
    expect((await call({ values: data })).status).toBe(400);
  }
  expect(http).not.toHaveBeenCalled();
});
it('не повторяет запись при обрыве связи или несовпадении выпуска и путей', async () => {
  http
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(Response.json({ releaseNo: 5, results }))
    .mockResolvedValueOnce(Response.json({ releaseNo: 4, results: [...results].reverse() }));
  for (let i = 0; i < 3; i++)
    await expect(writeValues(7, 4, values)).rejects.toThrow('не подтверждён');
  expect(http).toHaveBeenCalledTimes(3);
});
it('передаёт отказ с требуемым уровнем', async () => {
  http.mockResolvedValueOnce(
    Response.json(
      {
        type: 'urn:scada:problem:forbidden',
        code: 'forbidden',
        reason: 'level_too_low',
        requiredLevel: 9,
      },
      { status: 403, headers: { 'content-type': 'application/problem+json' } },
    ),
  );
  http.mockResolvedValueOnce(await call({ values }));
  await expect(writeValues(7, 4, values)).rejects.toThrow('9');
});
it('проверяет типы и границы, не преобразует пустой ввод в ноль', () => {
  const field = { name: 'v', valueType: 'int', min: 0, max: 10 } as const;
  expect(parseValue(field, '0')).toBe(0);
  for (const raw of ['', '1.2', '-1', '11', 'NaN', '0x1'])
    expect(() => parseValue(field, raw)).toThrow();
  expect(parseValue({ ...field, valueType: 'float' }, '1,5')).toBe(1.5);
  expect(parseValue({ name: 'b', valueType: 'bool' }, 'false')).toBe(false);
  expect(parseValue({ name: 's', valueType: 'string' }, ' 7 ')).toBe(' 7 ');
});
it('показывает действия только из меню или жеста, сохраняет ID выпуска и постоянный аргумент', () => {
  const node = {
    actions: [
      { id: 'p#1', key: 'a', inMenu: true },
      { id: 'p#2', key: 'b' },
      { id: 'p#3', key: 'c' },
    ],
    gestures: [
      { on: 'click', run: { kind: 'action', action: 'b', args: [{ name: 'v', value: 0 }] } },
    ],
    children: [],
  } as unknown as MonitorComponent;
  const items = choices(node);
  expect(items.map((i) => i.action.id)).toEqual(['p#1', 'p#2']);
  expect(items[1].args[0].value).toBe(0);
});
it('различает уровень ПЛК и права писателя внутреннего тега', () => {
  const tag = { name: 'A', valueType: 'int', path: 'a', internal: false } as const;
  const obj: InspectorObject = {
    id: 's/a',
    scene: 's',
    sceneName: 'S',
    name: 'A',
    tags: [tag, { ...tag, internal: true, path: 'b' }, { ...tag, internal: true, path: 'c' }],
  };
  const node = {
    id: obj.id,
    properties: [tag],
    internalTags: [
      { ...tag, path: 'b', operatorLevel: 3 },
      { ...tag, path: 'c' },
    ],
  } as unknown as MonitorComponent;
  expect(writable(node, obj, 2)).toEqual([]);
  expect(writable(node, obj, 3).map((f) => f.name)).toEqual(['b']);
  expect(writable(node, obj, 9).map((f) => f.name)).toEqual(['a', 'b']);
});
it('различает отказ, повтор, ошибку и неизвестное действие', () => {
  const reply = { type: 'actionResult', requestId: 'a' } as const;
  expect(() => actionResults({ ...reply, status: 'denied', requiredLevel: 6 })).toThrow('6');
  expect(() => actionResults({ ...reply, status: 'failed', message: 'Сбой' })).toThrow('Сбой');
  expect(() => actionResults({ ...reply, status: 'unknown_action' })).toThrow('выпуске');
  expect(() => actionResults({ ...reply, status: 'duplicate' })).toThrow('Повторное');
  expect(
    new ArgumentError([{ field: 'args[0].value', message: 'Ошибка' }])
      .fields([{ name: 'x', value: 0 }])
      .get('x'),
  ).toBe('Ошибка');
});
