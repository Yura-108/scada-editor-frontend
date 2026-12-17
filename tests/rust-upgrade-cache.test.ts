import { expect, it, vi } from 'vitest';
import { dropScene } from '@/core/project';
import { runRustProjectMutation } from '@/modules/editor/model/rustProjectMutation';

vi.mock('@/core/project', () => ({ dropScene: vi.fn() }));
vi.mock('@/core/access', () => ({
  grantOf: () => ({ edit: true }),
  useSessionUserStore: { getState: () => ({ admin: false }) },
}));
vi.mock('@/modules/editor/model/editorStoreInternals', () => ({ hasUnsavedWork: () => false }));
vi.mock('@/modules/editor/model/saveFlow', () => ({
  withSaveLock: (run: () => Promise<boolean>) => run(),
}));
vi.mock('@/modules/editor/model/editorStoreRef', () => ({ editorStore: () => store }));

const unchanged = { id: 9, name: 'Мойка', versionNo: 2 };
const previous = { id: 7, name: 'Подача', versionNo: 5 };
const changed = { ...previous, versionNo: 6, instances: 2 };
const clear = vi.fn();
const state = {
  projectList: [],
  currentProject: { id: 42 },
  sceneSource: 'draft',
  scene: unchanged,
  sceneList: [previous, unchanged],
  loadScene: vi.fn(),
  isSaving: false,
};
const store = {
  getState: () => state,
  setState: (patch: Partial<typeof state>) => Object.assign(state, patch),
  temporal: { getState: () => ({ clear }) },
};

it('обновляет только изменённые схемы и сохраняет историю пропущенного черновика', async () => {
  const skipped = [{ id: 9, name: 'Мойка', errors: [{ field: 'root', message: 'Ошибка' }] }];
  const original = state.sceneList;
  await runRustProjectMutation(42, async () => ({ scenes: [], skipped }));
  expect(state.sceneList).toBe(original);
  expect(state.isSaving).toBe(false);
  expect(dropScene).not.toHaveBeenCalled();
  await runRustProjectMutation(42, async () => ({ scenes: [changed], skipped }));
  expect(dropScene).toHaveBeenCalledExactlyOnceWith(42, 7);
  expect(state.sceneList[0].versionNo).toBe(6);
  expect(state.sceneList[1]).toBe(unchanged);
  expect(state.loadScene).not.toHaveBeenCalled();
  expect(clear).not.toHaveBeenCalled();
  expect(state.isSaving).toBe(false);
});
