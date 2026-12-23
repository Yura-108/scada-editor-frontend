import { afterEach, expect, it, vi } from 'vitest';
import { requestCreateScene } from '@/modules/editor/api/scenes';
import { requestSaveRustScene } from '@/modules/editor/api/saveRustScene';
import { saveRustSettings } from '@/modules/editor/api/rustProjectSettings';
import { sceneIssues, issueTarget } from '@/modules/editor/lib/rustValidation';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import { PROBLEM_TYPE_PREFIX } from '@/shared/contracts/rust/constants';

const document = {
  v: 1,
  root: {
    name: 'Корень',
    key: 'r',
    children: [
      {
        component: {
          key: 'a',
          name: 'Бак',
          internalTags: [{ name: 'LEVEL' }],
          children: [{ instance: { key: 'b', label: 'Насос' } }],
        },
      },
    ],
  },
} as unknown as SceneDocument;
const errors = [
  { field: 'document.root.children[0].internalTags[0].name', message: 'Имя занято' },
  { field: 'document.root.children[0].children[0]', message: 'Имя «MODE» занято' },
  { field: 'document.root.children[5]', message: 'Другой автор' },
];
afterEach(() => vi.unstubAllGlobals());
it('сопоставляет тег и экземпляр с ключами, сохраняет полный текст для отсутствующего узла', () => {
  expect(sceneIssues(document, errors)).toEqual([
    { ...errors[0], nodeKey: 'a', label: 'Бак · LEVEL' },
    { ...errors[1], nodeKey: 'b', label: 'Экземпляр · Насос' },
    errors[2],
  ]);
  expect(
    issueTarget(document, 'document.root.children[0].component.internalTags[0].name')?.tag?.name,
  ).toBe('LEVEL');
  expect(issueTarget(document, 'document.root.__proto__.name')).toBeUndefined();
});
it('сохраняет все замечания при создании, ручной записи и ошибке префикса', async () => {
  const fail = (errors: unknown) =>
    Response.json(
      { type: PROBLEM_TYPE_PREFIX + 'validation_failed', code: 'validation_failed', errors },
      { status: 400 },
    );
  const settings = [
    { field: 'document.addressPrefix', message: 'Нет ветки' },
    { field: 'document.internalTags[0].name', message: 'Занято' },
  ];
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(fail(errors))
      .mockResolvedValueOnce(fail(errors))
      .mockResolvedValueOnce(fail(settings)),
  );
  await expect(requestCreateScene('Бак', 7)).rejects.toMatchObject({ issues: errors });
  await expect(
    requestSaveRustScene(12, 7, { document, basedOnVersion: 1, saveKind: 'manual' }),
  ).rejects.toMatchObject({ issues: errors });
  await expect(saveRustSettings(7, { v: 1, internalTags: [] }, 1)).rejects.toMatchObject({
    issues: settings,
  });
});
