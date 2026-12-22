import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/runtime/actions/route';
import { fetchActionLog } from '@/modules/monitor/api/actionLog';

import { linkedProjectId } from '@/app/(app)/actions/linkedProjectId';

it('подставляет проект ссылки только после загрузки доступных проектов', () => {
  expect(linkedProjectId('10557', [])).toBeNull();
  expect(linkedProjectId('10557', [{ id: 7 }, { id: 10557 }])).toBe(10557);
});
it.each([undefined, '', '0', '-1', '7.0', '07', '7e0', '8', '9007199254740992'])(
  'не выбирает недоступный или некорректный проект %s',
  (id) => {
    expect(linkedProjectId(id, [{ id: 7 }])).toBeNull();
  },
);

const gateway = vi.fn<typeof fetch>();
const from = '2026-12-10T00:00:00.000Z',
  to = '2026-12-11T00:00:00.000Z';
const filter = { rust: true, projectId: 7, from: Date.parse(from), to: Date.parse(to) };
function request(params: Record<string, string>, cookie = 'rust_access_token=test') {
  const q = new URLSearchParams({ from, to, projectId: '7', ...params });
  return GET(
    new NextRequest('https://frontend.test/api/runtime/actions?' + q, { headers: { cookie } }),
    { params: Promise.resolve({}) },
  );
}
beforeEach(() => {
  vi.stubGlobal('fetch', gateway.mockReset());
  vi.stubEnv('RUST_GATEWAY_URL', 'https://gateway.test');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('передаёт только фильтры журнала и непрозрачный курсор проекта', async () => {
  const page = { entries: [], next: 'xyz' };
  gateway.mockResolvedValueOnce(Response.json(page));
  const params = { username: 'оператор', kind: 'INTERNAL_WRITE', limit: '1000', after: 'x+=/&' };
  const res = await request({ ...params, username: ' оператор ', size: '1', page: '2' });
  expect(await res.json()).toEqual(page);
  expect(gateway).toHaveBeenCalledExactlyOnceWith(
    'https://gateway.test/api/v1/runtime/projects/7/actions?' +
      new URLSearchParams({ from, to, ...params }),
    expect.objectContaining({ cache: 'no-store' }),
  );
  expect(new Headers(gateway.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer test');
});
it.each<Record<string, string>>([
  { projectId: '' },
  { projectId: '-1' },
  { projectId: '1/2' },
  { kind: 'PROPERTY_WRITE' },
  { kind: 'PROCEDURE' },
  { to: from },
  { from: 'bad' },
  { limit: '0' },
  { limit: '1001' },
])('отклоняет %j до обращения к шлюзу', async (params) => {
  expect((await request(params)).status).toBe(400);
  expect(gateway).not.toHaveBeenCalled();
});
it('требует Rust-сессию', async () => {
  expect((await request({}, '')).status).toBe(401);
  expect(gateway).not.toHaveBeenCalled();
});
it('сохраняет аргументы и причины отказов, читает следующую страницу только по next', async () => {
  const entry = {
    id: 1,
    ts: from,
    username: 'u',
    kind: 'ACTION',
    target: 'Выбор',
    componentId: '1/t',
    tags: [{ name: 'v', value: false }],
    outcome: 'OK',
  };
  gateway
    .mockResolvedValueOnce(Response.json({ entries: [entry], next: 'a+b' }))
    .mockResolvedValueOnce(
      Response.json({
        entries: [
          {
            ...entry,
            id: 2,
            kind: 'INTERNAL_WRITE',
            outcome: 'ERROR',
            error: 'denied',
            tags: [{ name: 'tank.level', value: 0 }],
          },
        ],
      }),
    );
  const first = await fetchActionLog(filter, 0, 100);
  expect(first.rows[0]).toMatchObject({
    projectId: 7,
    component: '1/t',
    tags: [{ arg: 'v', value: false }],
  });
  expect(first.next).toBe('a+b');
  const last = await fetchActionLog(filter, first.next!, 1);
  expect(last.rows[0]).toMatchObject({ tags: [{ tag: 'tank.level', value: 0 }], error: 'denied' });
  expect(last.next).toBeUndefined();
  expect(gateway.mock.calls[1][0]).toContain('after=a%2Bb');
});
it.each([0, 'next-page'])(
  'объясняет отсутствие назначения runtime на странице %s',
  async (page) => {
    gateway.mockResolvedValueOnce(Response.json({ code: 'conflict' }, { status: 409 }));
    const response = await request(typeof page === 'string' ? { after: page } : {});
    expect(response.status).toBe(409);
    gateway.mockResolvedValueOnce(response);
    await expect(fetchActionLog(filter, page, 100)).rejects.toThrow(
      new Error('Проект не назначен ни одному экземпляру runtime. Обратитесь к администратору.'),
    );
    expect(gateway).toHaveBeenCalledTimes(2);
  },
);
it('отличает отсутствующий проект от отсутствия назначения', async () => {
  gateway.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(fetchActionLog(filter, 0, 100)).rejects.toThrow(new Error('Проект не найден'));
});
it.each([400, 401, 403, 503])('не подменяет ошибку %i пустой выдачей', async (status) => {
  gateway.mockResolvedValueOnce(Response.json({}, { status }));
  await expect(fetchActionLog(filter, 0, 100)).rejects.toThrow();
});
it('отклоняет массив вместо страницы Rust', async () => {
  gateway.mockResolvedValueOnce(Response.json([]));
  await expect(fetchActionLog(filter, 0, 100)).rejects.toThrow('Некорректный ответ');
});
it('оставляет Java номера страниц и запрос по всем проектам', async () => {
  gateway.mockResolvedValueOnce(Response.json([{ kind: 'PROPERTY_WRITE' }]));
  const result = await fetchActionLog({ from: 0, to: 10 }, 1, 1);
  expect(result.next).toBe(2);
  expect(gateway.mock.calls[0][0]).toContain('page=1&size=1');
  expect(gateway.mock.calls[0][0]).not.toContain('projectId');
});
