import { afterEach, expect, it, vi } from 'vitest';
import { paramErrors } from '@/core/devices/lib/paramErrors';
import {
  createParamRequest,
  patchParamsRequest,
  ParamValidationError,
} from '@/core/devices/api/devicesApi';

const param = (key: string, name: string, value: string) => ({
  key,
  name,
  value,
  parentKey: 'site.tag',
  type: 'input',
  valueType: 'int',
});
const params = [
  param('7', 'Тип опроса', '1'),
  param('5', 'Период', '1'),
  param('11', 'Другой', '0'),
];
const check = (edits: Record<string, string>, rust = true) =>
  paramErrors(params, new Map(Object.entries(edits)), rust);
afterEach(() => vi.unstubAllGlobals());

it('не проверяет период при опросе каждый цикл и сохраняет проверку Java', () => {
  expect(check({ 5: 'abc' }).size).toBe(0);
  expect(check({ 5: 'abc' }, false).has('5')).toBe(true);
  expect(check({ 7: '1', 5: '1' }).size).toBe(0);
  expect(check({ 7: '2' }).has('7')).toBe(true);
});
it('учитывает сохранённый период при смене режима и не мешает другим правкам', () => {
  expect([...check({ 7: '0' }).keys()]).toEqual(['7']);
  expect([...check({ 7: '0', 5: '99' }).keys()]).toEqual(['5']);
  expect(paramErrors([params[1]], new Map([['5', '1']]), true).has('5')).toBe(true);
  expect(paramErrors([params[1], params[2]], new Map([['11', '2']]), true).size).toBe(0);
});
it.each(['100', '86400000', '', ' 500 '])('разрешает период «%s»', (value) => {
  expect(check({ 7: '0', 5: value }).size).toBe(0);
});
it.each(['99', '86400001', '1e3', '100.5', '-500', 'текст'])('отклоняет период «%s»', (value) => {
  expect(check({ 7: '0', 5: value }).has('5')).toBe(true);
});
function rejectFields(...fields: string[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json(
        {
          type: 'urn:scada:problem:validation_failed',
          code: 'validation_failed',
          errors: fields.map((field) => ({ field, message: 'Ошибка ' + field })),
        },
        { status: 400 },
      ),
    ),
  );
}
it('PATCH сопоставляет ошибки по порядку отправки, пропускает посторонние индексы', async () => {
  rejectFields('items[1].value', 'items[9].value', 'items[0].value', 'items[0].id');
  await expect(
    patchParamsRequest([
      { key: '7', value: '0' },
      { key: '5', value: '500' },
    ]),
  ).rejects.toMatchObject({
    fields: new Map([
      ['5', 'Ошибка items[1].value'],
      ['7', 'Ошибка items[0].value'],
    ]),
  });
});
it('не угадывает поле PATCH при неизвестном пути', async () => {
  rejectFields('value');
  await expect(patchParamsRequest([{ key: '7', value: '0' }])).rejects.not.toBeInstanceOf(
    ParamValidationError,
  );
});
it('POST возвращает ошибку для поля значения', async () => {
  rejectFields('value');
  await expect(
    createParamRequest({ id: 3, value: '1', parentKey: 'site.tag' }),
  ).rejects.toMatchObject({ fields: new Map([['value', 'Ошибка value']]) });
});
