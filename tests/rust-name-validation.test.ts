import { expect, it } from 'vitest';
import { rustNameError } from '@/shared/lib/rustNameError';
import { validateRustDocument } from '@/modules/editor/lib/validateRustDocument';
import { draftOf, emptyTable, toDocument } from '@/modules/data/lib/rustTable';

it.each([
  0, 9, 0x7f, 0x9f, 0xad, 0x200b, 0x2028, 0x2029, 0xfeff, 0x34f, 0x115f, 0x1160, 0x17b4, 0x17b5,
  0x180b, 0x180d, 0x180e, 0x180f, 0x2800, 0x3164, 0xfe00, 0xfe0f, 0xffa0, 0xe0100, 0xe01ef,
])('отклоняет невидимый знак с кодом %i', (code) => {
  const char = String.fromCodePoint(code);
  for (const name of ['admin' + char, char + 'Цех', 'A' + char + '1'])
    expect(rustNameError(name)).toBeTruthy();
});
it('сохраняет видимые знаки и не удаляет селектор варианта', () => {
  for (const name of [
    'Цех 2',
    'Танк_1',
    '한글',
    '⠁',
    '⚙',
    '💧',
    'е\u0301',
    'A\uFE10',
    'A\u{E01F0}',
  ])
    expect(rustNameError(name)).toBeUndefined();
  expect(rustNameError('⚙\uFE0F')).toBeTruthy();
});
it('указывает путь к имени вложенного элемента и аргументу экземпляра', () => {
  const name = 'A\u2800';
  expect(() =>
    validateRustDocument({ root: { children: [{ component: { drawing: [{ name }] } }] } }),
  ).toThrow('document.root.children[0].component.drawing[0].name');
  expect(() =>
    validateRustDocument({ root: { children: [{ instance: { args: [{ param: name }] } }] } }),
  ).toThrow('document.root.children[0].instance.args[0].param');
  expect(() => validateRustDocument({ root: { actions: [{ args: [{ name }] }] } })).toThrow(
    'document.root.actions[0].args[0].name',
  );
  expect(() => validateRustDocument({ internalTags: [{ name }] })).toThrow(
    'document.internalTags[0].name',
  );
  expect(() => validateRustDocument({ params: [{ name }] })).toThrow('document.params[0].name');
  expect(() =>
    validateRustDocument({ root: { properties: [{ tag: { absolute: name } }] } }),
  ).toThrow('document.root.properties[0].tag.absolute');
  expect(() => validateRustDocument({ name })).toThrow('document.name');
});
it('указывает путь к ссылке в ячейке, тренде и жесте', () => {
  const property = 'A\u3164';
  const check = (props: unknown) => () => validateRustDocument({ root: { drawing: [{ props }] } });
  expect(check({ cells: [{ source: { property } }] })).toThrow('props.cells[0].source.property');
  expect(check({ trend: { pens: [{ property }] } })).toThrow('props.trend.pens[0].property');
  expect(() =>
    validateRustDocument({
      root: { gestures: [{ run: { kind: 'openScene', args: [{ value: property }] } }] },
    }),
  ).toThrow('gestures[0].run.args[0].value');
  expect(() => validateRustDocument({ params: [{ values: [property] }] })).toThrow(
    'document.params[0].values[0]',
  );
});
it('не принимает данные и скрипты за имена', () => {
  const name = 'A\u2800';
  expect(() =>
    validateRustDocument({
      root: {
        bindings: [{ name: 'Видимость', code: name }],
        internalTags: [{ name: 'Тег', default: { name } }],
      },
    }),
  ).not.toThrow();
});
it('проверяет заголовки таблицы и ключи строк', () => {
  const draft = { ...draftOf(emptyTable()), name: 'Table1' };
  expect(() => toDocument({ ...draft, title: 'X\u3164' })).toThrow('Заголовок таблицы');
  expect(() => toDocument({ ...draft, rows: [{ key: 'X\u3164', cells: [] }] })).toThrow('Строка 1');
});
