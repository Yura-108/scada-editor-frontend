import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi, afterEach } from 'vitest';
import { RustUpgradeReport } from '@/modules/editor/ui/project/RustUpgradeReport';
import { upgradeRustTemplate } from '@/modules/editor/api/rustTemplates';
import type { UpgradeReport } from '@/shared/contracts/rust/UpgradeReport';

const changed = { id: 7, name: 'Подача', versionNo: 6, instances: 2 };
const skipped = {
  id: 9,
  name: 'Мойка',
  errors: [
    { field: 'root.children[0]', message: 'Нет версии шаблона' },
    { field: '', message: 'Ошибка документа' },
  ],
};
const render = (report: UpgradeReport) =>
  renderToStaticMarkup(createElement(RustUpgradeReport, { report }));
afterEach(() => {
  vi.unstubAllGlobals();
});

it('показывает новые версии, снятые аргументы и причины пропуска одновременно', async () => {
  const report = {
    scenes: [changed],
    skipped: [skipped],
    droppedArgs: [{ sceneId: 7, instance: 'v11', param: 'уровень' }],
  };
  const fetch = vi.fn().mockResolvedValue(Response.json(report));
  vi.stubGlobal('fetch', fetch);
  const result = await upgradeRustTemplate(42, 8, { toVersion: 3 });
  expect(result).toEqual(report);
  expect(fetch).toHaveBeenCalledTimes(1);
  const html = render(result);
  for (const part of [
    'Обновлено схем: 1. Пропущено: 1',
    'Подача · версия 6 · экземпляров: 2',
    'v11 · уровень',
    'Мойка (№9)',
    'root.children[0]',
    'Нет версии шаблона',
    'Ошибка документа',
  ])
    expect(html).toContain(part);
});
it('отличает пропуск всех схем от пустого результата', () => {
  const html = render({ scenes: [], skipped: [skipped], droppedArgs: [] });
  expect(html).toContain('Не удалось обновить ни одну схему');
  expect(html).not.toContain('Изменений нет');
  expect(html).not.toContain('Обновлённые схемы');
  expect(render({ scenes: [], skipped: [], droppedArgs: [] })).toContain('Изменений нет');
});
it('откладывает вывод ошибок до раскрытия при нескольких пропусках', () => {
  const html = render({ scenes: [], skipped: [skipped, { ...skipped, id: 10 }], droppedArgs: [] });
  expect(html).toContain('№10');
  expect(html).not.toContain('Нет версии шаблона');
});
it('принимает ответ 1.18 без skipped', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ scenes: [changed], droppedArgs: [] })),
  );
  const result = await upgradeRustTemplate(42, 8, { toVersion: 3, scenes: [7] });
  expect(result.skipped).toEqual([]);
  expect(render(result)).toContain('Подача');
  expect(render(result)).not.toContain('Пропущенные схемы');
});
it('не выдаёт повреждённый список ошибок за успешное обновление', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ scenes: [], droppedArgs: [], skipped: [{ ...skipped, errors: null }] }),
      ),
  );
  await expect(upgradeRustTemplate(42, 8, { toVersion: 3 })).rejects.toThrow('некорректный отчёт');
});
