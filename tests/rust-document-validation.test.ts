import { afterEach, expect, it, vi } from 'vitest';
import { validateRustDocument as check } from '@/modules/editor/lib/validateRustDocument';
import { createRustTemplate, saveRustTemplate } from '@/modules/editor/api/rustTemplates';
import { saveRustSettings } from '@/modules/editor/api/rustProjectSettings';

afterEach(() => vi.unstubAllGlobals());

it.each([
  '/api/secret',
  '/images/a/../b',
  '/images//b',
  '/images/./b',
  '/images/b%20a',
  '/images/b?x',
  '/images/b#x',
  'https://example.test/a',
  'data:image/png;base64,?',
])('отклоняет %s в кадре до отправки шаблона', async (src) => {
  const invalid = { root: { frames: [{ overrides: [{ props: { src } }] }] } };
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  await expect(createRustTemplate(invalid)).rejects.toThrow('frames[0].overrides[0].props.src');
  await expect(saveRustTemplate(1, invalid, 3)).rejects.toThrow('props.src');
  expect(fetchMock).not.toHaveBeenCalled();
});
it.each(['component', 'instance'])('проверяет первый сегмент устройства %s', (type) => {
  const test = (relative: string) =>
    check({
      root: {
        children: [
          {
            component: {
              links: [{ name: 'K1' }],
              children: [{ [type]: { device: { relative } } }],
            },
          },
        ],
      },
    });
  expect(() => test('K1.ST')).toThrow('children[0].device');
  expect(() => test('K11.ST')).not.toThrow();
});
it.each([
  { internalTags: [{ storage: { kind: 'memory', value: null } }] },
  { internalTags: [{ writers: [{ kind: 'recipe', recipes: null }] }] },
  { root: { gestures: [{ run: { kind: 'action', args: null } }] } },
  { params: [{ target: null }] },
])('проверяет явный null в варианте модели', (value) => {
  expect(() => check(value)).toThrow('null');
});
it('принимает изображения и не меняет типы данных', () => {
  const doc = {
    root: {
      drawing: [
        { props: { src: '/images/цех/a.png' } },
        { props: { src: 'data:image/png;base64,YQ==' } },
      ],
      properties: [{ valueType: 'float', default: 0 }],
    },
  };
  const original = structuredClone(doc);
  check(doc);
  expect(doc).toEqual(original);
});
it('сохраняет номера версий при конфликте настроек', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json(
        {
          type: 'urn:scada:problem:version_mismatch',
          code: 'version_mismatch',
          baseVersion: 3,
          currentVersion: 5,
        },
        { status: 409 },
      ),
    ),
  );
  await expect(saveRustSettings(7, { v: 1, internalTags: [] }, 3)).rejects.toMatchObject({
    conflict: { base_version: 3, current_version: 5 },
  });
});
