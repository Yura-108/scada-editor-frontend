import { afterEach, expect, it, vi } from 'vitest';
import { templateGroups, groupError } from '@/modules/editor/lib/rustTemplateGroups';
import {
  moveRustTemplates,
  createRustTemplate,
  MissingTemplateError,
} from '@/modules/editor/api/rustTemplates';

afterEach(() => vi.unstubAllGlobals());

it('различает регистр групп, ставит «Без группы» в конец, ищет по имени', () => {
  const items = [undefined, 'мойка', 'Мойка', 'Арматура'].map((group, i) => ({
    name: i === 3 ? 'Насос' : 'Клапан ' + i,
    id: i + 1,
    group,
    versionNo: 2,
    updatedAt: '2026-01-02T10:00:00Z',
  }));
  const labels = templateGroups(items).map(([name]) => name);
  expect(labels[0]).toBe('Арматура');
  expect(labels.slice(1, 3).sort()).toEqual(['Мойка', 'мойка']);
  expect(labels.at(-1)).toBe('');
  expect(templateGroups(items, ' КЛАПАН ').length).toBe(3);
  expect(templateGroups(items, 'мойка')).toEqual([]);
});

it('проверяет Unicode, пробелы по краям и лимит в символах', () => {
  for (const value of ['', ' ', ' Т', 'Т ', 'А\u2800', 'а\uFEFF', 'а\nб', 'а'.repeat(101)])
    expect(groupError(value)).toBeTruthy();
  expect(groupError('🔧'.repeat(100))).toBeUndefined();
});

it('не отправляет пустую группу или недопустимое число шаблонов, снимает группу только явно', async () => {
  const send = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', send);
  await expect(moveRustTemplates([1], '')).rejects.toThrow();
  await expect(createRustTemplate({ name: 'Насос' }, '')).rejects.toThrow();
  await expect(moveRustTemplates([], 'А')).rejects.toThrow();
  await expect(moveRustTemplates(Array(1001).fill(1), 'А')).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await moveRustTemplates([1], null);
  expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ templates: [1] });
  await moveRustTemplates(Array(1000).fill(1), 'А');
  expect(JSON.parse(send.mock.calls[1][1].body).group).toBe('А');
});

it('при исчезновении шаблона не повторяет перенос без участия пользователя', async () => {
  const send = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', send);
  await expect(moveRustTemplates([7, 8], 'Мойка')).rejects.toThrow(MissingTemplateError);
  expect(send).toHaveBeenCalledTimes(1);
});
