import { afterEach, describe, expect, it, vi } from 'vitest';
import { canOpenInEditor, grantOf, operateLevelOf } from '@/core/access';
import { normalizeProjectList } from '@/core/project';
import { requestProjectList } from '@/modules/editor/api/projects';
import { requestSceneList } from '@/modules/editor/api/scenes';
import type { ProjectList } from '@/shared/contracts/rust/ProjectList';
import type { SceneList } from '@/shared/contracts/rust/SceneList';

const timestamp = '2026-12-08T10:00:00.000Z';
const projects = {
  items: [
    {
      id: 7,
      name: 'Мойка',
      createdAt: timestamp,
      access: { projectId: 7, view: true, operate: false, edit: true, level: 1 },
    },
    {
      id: 9,
      name: 'Операции',
      createdAt: timestamp,
      access: { projectId: 9, view: false, operate: true, edit: false, level: 6 },
    },
  ],
} satisfies ProjectList;
const scenes = {
  items: [{ id: 70, name: 'Мойка 1', versionNo: 4, updatedAt: timestamp }],
} satisfies SceneList;

function mockJson(body: unknown, init?: ResponseInit) {
  const fetchApi = vi.fn(async () => Response.json(body, init));
  vi.stubGlobal('fetch', fetchApi);
  return fetchApi;
}

afterEach(() => vi.unstubAllGlobals());

describe('списки проектов и схем редактора', () => {
  it('читает проекты Rust и сохраняет права, используемые редактором и монитором', async () => {
    const fetchApi = mockJson(projects);
    const result = await requestProjectList();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Список проектов не загружен');

    const normalized = normalizeProjectList(result.data);
    expect(normalized).toEqual([
      { id: 7, name: 'Мойка', access: { view: true, operate: false, edit: true, level: 1 } },
      { id: 9, name: 'Операции', access: { view: false, operate: true, edit: false, level: 6 } },
    ]);
    const operatorGrant = grantOf(normalized[1], false);
    expect(canOpenInEditor(operatorGrant)).toBe(false);
    expect(operateLevelOf(operatorGrant)).toBe(6);
    expect(fetchApi).toHaveBeenCalledExactlyOnceWith('/api/editor/projects');
  });

  it('читает массив проектов Java и пропускает строки Rust без идентификатора или имени', () => {
    expect(normalizeProjectList([{ id: 7, name: 'Мойка' }])).toEqual([{ id: 7, name: 'Мойка' }]);
    expect(
      normalizeProjectList({ items: [null, { name: 'Без ID' }, projects.items[0]] }),
    ).toHaveLength(1);
    expect(normalizeProjectList({ items: {} })).toEqual([]);
  });

  it('читает черновики Rust по действующему маршруту фронтенда', async () => {
    const fetchApi = mockJson({ items: [scenes.items[0], null, { id: -1, name: 'Некорректная' }] });
    await expect(requestSceneList(7, 'draft')).resolves.toEqual({
      kind: 'list',
      list: [{ id: 70, name: 'Мойка 1', versionNo: 4 }],
      releaseVersion: null,
    });
    expect(fetchApi).toHaveBeenCalledExactlyOnceWith('/api/editor/scene?project_id=7');
  });

  it('сохраняет список черновиков Java и метаданные prod-выпуска', async () => {
    const list = [{ id: 70, name: 'Мойка 1' }];
    const fetchApi = mockJson(list, { headers: { 'X-Release-Version': '3' } });
    await expect(requestSceneList(7, 'draft')).resolves.toEqual({
      kind: 'list',
      list,
      releaseVersion: null,
    });
    await expect(requestSceneList(7, 'release')).resolves.toEqual({
      kind: 'list',
      list,
      releaseVersion: 3,
    });
    expect(fetchApi).toHaveBeenLastCalledWith('/api/runtime/projects/7/scenes');
  });

  it('сохраняет отказ монитора при недоступном prod-выпуске', async () => {
    mockJson({}, { status: 409 });
    await expect(requestSceneList(7, 'release')).resolves.toEqual({ kind: 'releaseUnavailable' });
  });
});
