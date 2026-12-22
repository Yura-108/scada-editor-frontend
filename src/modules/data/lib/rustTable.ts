import { rustNameError } from '@/shared/lib/rustNameError';
import type { DataColumn, DataTableDocument, DataValueType } from '@/shared/contracts/rust';
import { MODEL_FORMAT_VERSION } from '@/shared/contracts/rust/constants';

export const types: DataValueType[] = ['string', 'int', 'float', 'bool', 'json'];
const namePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;
export function emptyTable(): DataTableDocument {
  return { v: MODEL_FORMAT_VERSION, name: '', columns: [], rows: [] };
}

// Пустое поле означает отсутствие значения. Явные "" и null остаются значениями JSON.
export function draftOf(doc: DataTableDocument) {
  const names = new Set(doc.columns.map((c) => c.name));
  if (doc.rows.some((row) => Object.keys(row.values).some((name) => !names.has(name))))
    throw new Error('В таблице есть значения неизвестных колонок');
  return {
    name: doc.name,
    title: doc.title ?? '',
    description: doc.description ?? '',
    columns: doc.columns.map((c) => ({ ...c, default: JSON.stringify(c.default) ?? '' })),
    rows: doc.rows.map((row) => ({
      key: row.key,
      cells: doc.columns.map((c) =>
        Object.hasOwn(row.values, c.name) ? JSON.stringify(row.values[c.name]) : '',
      ),
    })),
  };
}
export type Draft = ReturnType<typeof draftOf>;
function value(text: string, type: DataValueType, field: string) {
  if (text === '') return undefined;
  try {
    const parsed: unknown = JSON.parse(text, (_key, v) => {
      if (
        typeof v === 'number' &&
        (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v)))
      )
        throw new Error();
      return v;
    });
    if (
      type === 'json' ||
      (type === 'string' && typeof parsed === 'string') ||
      (type === 'bool' && typeof parsed === 'boolean') ||
      (type === 'int' && Number.isSafeInteger(parsed)) ||
      (type === 'float' && typeof parsed === 'number')
    )
      return parsed;
  } catch {
    /* Показываем поле и ожидаемый тип. */
  }
  throw new Error(`${field} — требуется ${type} в формате JSON`);
}
export function toDocument(draft: Draft): DataTableDocument {
  if (rustNameError(draft.title))
    throw new Error('Заголовок таблицы — уберите управляющие и невидимые символы');
  if (!namePattern.test(draft.name))
    throw new Error(
      'Имя таблицы должно начинаться с латинской буквы или _. Далее допустимы также цифры.',
    );
  if (draft.columns.length > 64 || draft.rows.length > 10000)
    throw new Error('Допустимо до 64 колонок и 10 000 строк.');
  const names = new Set<string>();
  const columns: DataColumn[] = draft.columns.map((c, index) => {
    if (
      !namePattern.test(c.name) ||
      c.name === 'key' ||
      names.has(c.name) ||
      !types.includes(c.valueType)
    )
      throw new Error(
        `Колонка ${index + 1} — проверьте имя и тип. Имена должны быть уникальными, key зарезервировано.`,
      );
    if (rustNameError(c.title ?? ''))
      throw new Error(`Заголовок колонки ${index + 1} — уберите управляющие и невидимые символы`);
    names.add(c.name);
    return {
      ...c,
      title: c.title || undefined,
      default: value(c.default, c.valueType, `По умолчанию для ${c.name}`),
    };
  });
  const keys = new Set<string>();
  const rows = draft.rows.map(({ key, cells }, index) => {
    const label = `Строка ${index + 1}`;
    if (rustNameError(key))
      throw new Error(label + ' — уберите управляющие и невидимые символы из ключа');
    if (!key || Array.from(key).length > 200 || keys.has(key))
      throw new Error(label + ' — нужен уникальный ключ длиной от 1 до 200 символов');
    keys.add(key);
    const entries: [string, unknown][] = [];
    columns.forEach((c, i) => {
      const field = label + ', ' + c.name;
      const v = value(cells[i], c.valueType, field);
      if (v !== undefined) entries.push([c.name, v]);
      else if (c.required && c.default === undefined)
        throw new Error(field + ' — обязательное значение');
    });
    return { key, values: Object.fromEntries(entries) };
  });
  const doc = {
    v: MODEL_FORMAT_VERSION,
    name: draft.name,
    title: draft.title || undefined,
    description: draft.description || undefined,
    columns,
    rows,
  };
  if (new TextEncoder().encode(JSON.stringify(doc)).length > 1048576)
    throw new Error('Таблица превышает 1 МиБ');
  return doc;
}
