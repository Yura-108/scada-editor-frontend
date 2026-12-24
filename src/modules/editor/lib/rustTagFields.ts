import type { Component } from '@/shared/contracts/rust/Component';
import type { InternalTag } from '@/shared/contracts/rust/InternalTag';
import type { TagProperty } from '@/shared/contracts/rust/TagProperty';
import type { Writer } from '@/shared/contracts/rust/Writer';
import type { ValueType } from '@/shared/contracts/rust/ValueType';
import {
  ITEMS_MAX,
  NAME_MAX_CHARS,
  PATH_MAX_CHARS,
  LABEL_MAX_CHARS,
  VALUE_MAX_CHARS,
  LEVEL_MIN,
  LEVEL_MAX,
  WRITERS_MAX,
  RECIPES_MAX,
  SCRIPT_MAX_CHARS,
  DESCRIPTION_MAX_CHARS,
} from '@/shared/contracts/rust/constants';
import { rustNameError } from '@/shared/lib/rustNameError';
import { createUuid } from '@/shared/lib/createUuid';

export type ComponentTag = TagProperty | InternalTag;
export const valueTypes = {
  int: 'Целое',
  float: 'Вещественное',
  bool: 'Логическое',
  string: 'Строка',
};
export function tagFields(internal: boolean, tag?: ComponentTag) {
  const plc = tag && 'tag' in tag ? tag : undefined;
  const local = tag && 'storage' in tag ? tag : undefined;
  const writers = local?.writers ?? [];
  const operator = writers.find((w) => w.kind === 'operator');
  const recipes = writers.find((w) => w.kind === 'recipes');
  const path = plc?.tag;
  return {
    internal,
    key: tag?.key ?? createUuid(),
    name: tag?.name ?? '',
    valueType: tag?.valueType ?? ('int' as ValueType),
    hasDefault: tag?.default !== undefined,
    initial: String(
      tag?.default ?? (tag?.valueType === 'bool' ? false : tag?.valueType === 'string' ? '' : 0),
    ),
    label: plc?.label ?? '',
    gatewayName: plc?.gatewayName ?? '',
    relative: path ? 'relative' in path : true,
    path: path ? ('relative' in path ? path.relative : path.absolute) : '',
    description: local?.description ?? '',
    storage: local?.storage.kind ?? ('transient' as InternalTag['storage']['kind']),
    formula: local?.storage.kind === 'computed' ? local.storage.formula : '',
    scripts: local ? writers.some((w) => w.kind === 'scripts') : true,
    operator: !!operator,
    level: String(operator?.level ?? LEVEL_MIN),
    tasks: writers.flatMap((w) => (w.kind === 'task' ? [w.task] : [])).join('\n'),
    recipes: !!recipes,
    recipeNames: recipes?.recipes?.join('\n') ?? '',
    archive: !!local?.archive,
    deadband: String(local?.archive?.deadband ?? 0),
  };
}
export type TagFields = ReturnType<typeof tagFields>;
export type FieldProps = { data: TagFields; update: (changes: Partial<TagFields>) => void };
export function validName(value: string) {
  return (
    !!value &&
    value === value.trim() &&
    !rustNameError(value) &&
    !/^\$|[.{}\/\\]/.test(value) &&
    Array.from(value).length <= NAME_MAX_CHARS
  );
}
export function checkTagName(c: Component, name: string, key?: string) {
  if (!validName(name))
    throw Error('Введите имя без точек, скобок, служебных знаков и пробелов по краям.');
  if (
    [...c.properties, ...c.internalTags, ...c.links].some(
      (t) => t.key !== key && t.name === name,
    ) ||
    c.children.some((n) => {
      const d = ('component' in n ? n.component : n.instance).device;
      return d && 'relative' in d && d.relative.split('.')[0] === name;
    })
  )
    throw Error('Имя уже занято свойством, тегом, ссылкой или устройством дочернего элемента.');
}
export function tagAddress(path: string, relative: boolean) {
  if (
    !path ||
    path.length > PATH_MAX_CHARS ||
    rustNameError(path) ||
    path
      .split('.')
      .some((p) => !p || p !== p.trim() || p.length > NAME_MAX_CHARS || /[\/\\]/.test(p))
  )
    throw Error('Проверьте путь тега и разделители.');
  return relative ? { relative: path } : { absolute: path };
}
function numberValue(raw: string) {
  const n = Number(raw);
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()) || !Number.isFinite(n))
    throw Error('Введите конечное число. Дробную часть отделите точкой.');
  return n;
}
function initialValue({ valueType, initial }: TagFields) {
  if (valueType === 'string') {
    if (initial.length > VALUE_MAX_CHARS) throw Error('Начальное значение слишком длинное.');
    return initial;
  }
  if (valueType === 'bool') return initial === 'true';
  const n = numberValue(initial);
  if (valueType === 'int' && !Number.isSafeInteger(n))
    throw Error('Укажите целое число в безопасном диапазоне.');
  return n;
}
function names(text: string) {
  const values = text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (new Set(values).size !== values.length) throw Error('Уберите повторяющиеся имена.');
  return values;
}
function writers(f: TagFields, previous?: InternalTag) {
  if (previous) {
    const old = tagFields(true, previous);
    const keys = ['scripts', 'operator', 'level', 'recipes', 'recipeNames', 'tasks'] as const;
    if (previous.storage.kind !== 'computed' && keys.every((k) => old[k] === f[k]))
      return previous.writers;
  }
  const result: Writer[] = [];
  if (f.scripts) result.push({ kind: 'scripts' });
  if (f.operator) {
    const level = numberValue(f.level);
    if (!Number.isInteger(level) || level < LEVEL_MIN || level > LEVEL_MAX)
      throw Error('Уровень оператора от ' + LEVEL_MIN + ' до ' + LEVEL_MAX + '.');
    result.push({ kind: 'operator', level });
  }
  for (const task of names(f.tasks)) {
    if (!validName(task)) throw Error('Проверьте имя задачи «' + task + '».');
    result.push({ kind: 'task', task });
  }
  if (f.recipes) {
    const recipes = names(f.recipeNames);
    if (recipes.length > RECIPES_MAX || recipes.some((n) => rustNameError(n)))
      throw Error('Проверьте имена и количество рецептов.');
    result.push(recipes.length ? { kind: 'recipes', recipes } : { kind: 'recipes' });
  }
  if (!result.length || result.length > WRITERS_MAX)
    throw Error('Укажите от 1 до ' + WRITERS_MAX + ' источников записи.');
  return result;
}
export function buildTag(c: Component, f: TagFields): ComponentTag {
  const { key, name, valueType } = f;
  const list = f.internal ? c.internalTags : c.properties;
  if (list.length >= ITEMS_MAX && !list.some((t) => t.key === key))
    throw Error('Достигнут предел числа тегов.');
  checkTagName(c, name, key);
  const base = { key, name, valueType };
  if (!f.internal) {
    if (
      f.label.length > LABEL_MAX_CHARS ||
      f.gatewayName.length > NAME_MAX_CHARS ||
      rustNameError(f.label) ||
      rustNameError(f.gatewayName)
    )
      throw Error('Проверьте подпись и имя в ПЛК.');
    return {
      ...base,
      ...(f.label && { label: f.label }),
      ...(f.gatewayName && { gatewayName: f.gatewayName }),
      ...(f.hasDefault && { default: initialValue(f) }),
      tag: tagAddress(f.path, f.relative),
    };
  }
  const computed = f.storage === 'computed';
  if (
    computed &&
    (!f.formula.trim() || f.formula.includes('\0') || f.formula.length > SCRIPT_MAX_CHARS)
  )
    throw Error('Проверьте формулу вычисляемого тега.');
  if (f.description.length > DESCRIPTION_MAX_CHARS) throw Error('Описание слишком длинное.');
  const deadband = f.archive ? numberValue(f.deadband) : 0;
  if (deadband < 0) throw Error('Зона нечувствительности не может быть отрицательной.');
  return {
    ...base,
    default: initialValue(f),
    ...(f.description && { description: f.description }),
    storage:
      f.storage === 'computed' ? { kind: 'computed', formula: f.formula } : { kind: f.storage },
    writers: computed
      ? []
      : writers(
          f,
          c.internalTags.find((t) => t.key === key),
        ),
    ...(f.archive && { archive: { deadband } }),
  };
}
