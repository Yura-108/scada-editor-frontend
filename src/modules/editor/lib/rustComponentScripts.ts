import type { Component } from '@/shared/contracts/rust/Component';
import type { Action } from '@/shared/contracts/rust/Action';
import type { ArgDecl } from '@/shared/contracts/rust/ArgDecl';
import type { Binding } from '@/shared/contracts/rust/Binding';
import type { Reaction } from '@/shared/contracts/rust/Reaction';
import {
  ARGS_MAX,
  ITEMS_MAX,
  LABEL_MAX_CHARS,
  LEVEL_MIN,
  LEVEL_MAX,
  SCOPE_LIST_MAX,
  PATH_MAX_CHARS,
  PARENT,
} from '@/shared/contracts/rust/constants';
import { rustNameError } from '@/shared/lib/rustNameError';
import { createUuid } from '@/shared/lib/createUuid';
import { validName } from './rustTagFields';
import { checkRustScript } from './rustScriptCheck';
import { readGestureArgs } from './rustGestureArgs';

export const groups = { binding: 'bindings', action: 'actions', reaction: 'reactions' } as const;
export type ScriptType = keyof typeof groups;
export function argumentFields(arg?: ArgDecl) {
  return {
    name: arg?.name ?? '',
    label: arg?.label ?? '',
    valueType: arg?.valueType ?? ('int' as ArgDecl['valueType']),
    min: String(arg?.min ?? ''),
    max: String(arg?.max ?? ''),
  };
}
export function scriptFields(kind: ScriptType, item?: Binding | Action | Reaction) {
  const a = item && 'args' in item ? item : undefined;
  const b = item && 'triggers' in item ? item : undefined;
  const r = item && 'writes' in item ? item : undefined;
  return {
    kind,
    key: item?.key ?? createUuid(),
    name: item?.name ?? '',
    code: b?.code ?? a?.script ?? r?.script ?? '',
    level: String(a?.level ?? LEVEL_MIN),
    inMenu: a?.inMenu ?? false,
    args: a?.args.map(argumentFields) ?? [],
    enabled: b?.enabled ?? true,
    triggers: b?.triggers.join('\n') ?? '',
    trigger: r?.trigger ?? '',
    writes: r?.writes.join('\n') ?? '',
    deadband: String(r?.deadband ?? ''),
    fireOnStartup: r?.fireOnStartup ?? false,
  };
}
export type ScriptFields = ReturnType<typeof scriptFields>;
export type ScriptProps = { data: ScriptFields; update: (changes: Partial<ScriptFields>) => void };
export const lines = (value: string) =>
  value
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
function path(value: string) {
  const parts = value.split('.');
  while (parts[0] === PARENT) parts.shift();
  if (value.length > PATH_MAX_CHARS || !parts.length || !parts.every(validName))
    throw Error('Проверьте путь «' + value + '». Пример пути — V11.ST.');
  return value;
}
function paths(value: string) {
  const list = lines(value).map(path);
  if (list.length > SCOPE_LIST_MAX || list.length !== new Set(list).size)
    throw Error('Укажите до ' + SCOPE_LIST_MAX + ' путей без повторов.');
  return list;
}
function numeric(text: string) {
  if (!text.trim() || !Number.isFinite(Number(text))) throw Error('Введите конечное число.');
  return Number(text);
}
function declarations(fields: ScriptFields['args']) {
  if (fields.length > ARGS_MAX) throw Error('Слишком много аргументов.');
  const names = new Set<string>();
  return fields.map(({ name, label, valueType, min, max }) => {
    if (!validName(name) || names.has(name))
      throw Error('Укажите уникальные имена аргументов без точек и скобок.');
    names.add(name);
    if (label.length > LABEL_MAX_CHARS || rustNameError(label))
      throw Error('Проверьте подпись аргумента.');
    const arg: ArgDecl = { name, valueType, ...(label && { label }) };
    if (valueType === 'int' || valueType === 'float') {
      if (min.trim()) arg.min = numeric(min);
      if (max.trim()) arg.max = numeric(max);
      if (arg.min !== undefined && arg.max !== undefined && arg.min > arg.max)
        throw Error('Минимум больше максимума у аргумента «' + name + '».');
    }
    return arg;
  });
}
function checkCalls(component: Component, actions: Action[]) {
  for (const { run } of component.gestures) {
    if (run.kind === 'action') {
      const action = actions.find((a) => a.key === run.action);
      if (!action) throw Error('Сначала отвяжите действие на вкладке «События».');
      try {
        readGestureArgs(JSON.stringify(run.args ?? []), action);
      } catch {
        throw Error('Сначала измените параметры вызова на вкладке «События».');
      }
    }
    if (run.kind === 'script') {
      const issues = (list: Action[]) =>
        checkRustScript({ kind: 'click', actions: list }, run.code).filter((i) => !i.warning);
      const before = issues(component.actions);
      if (
        issues(actions).some(
          (i) => !before.some((b) => i.message === b.message && i.line === b.line),
        )
      )
        throw Error('Изменение нарушит вызов в скрипте клика. Сначала измените событие.');
    }
  }
}
function replace<T extends { key: string }>(list: T[], key: string, next?: T) {
  if (!next) return list.filter((t) => t.key !== key);
  if (list.some((t) => t.key === key)) return list.map((t) => (t.key === key ? next : t));
  if (list.length >= ITEMS_MAX) throw Error('Достигнут предел числа скриптов.');
  return [...list, next];
}
export function changeScript(c: Component, f: ScriptFields, remove = false): Component {
  const { kind, key, name, code } = f;
  const list = c[groups[kind]];
  if (!remove) {
    if (!validName(name) || list.some((s) => s.name === name && s.key !== key))
      throw Error('Укажите уникальное имя без точек и скобок.');
    const error = checkRustScript({ kind, actions: c.actions, writes: lines(f.writes) }, code).find(
      (i) => !i.warning,
    );
    if (error) throw Error('Строка ' + error.line + ' — ' + error.message);
  }
  if (kind === 'binding')
    return {
      ...c,
      bindings: replace(
        c.bindings,
        key,
        remove ? undefined : { key, name, code, enabled: f.enabled, triggers: paths(f.triggers) },
      ),
    };
  if (kind === 'reaction') {
    if (remove) return { ...c, reactions: replace(c.reactions, key) };
    const writes = paths(f.writes);
    if (!writes.length) throw Error('Укажите хотя бы один путь записи реакции.');
    const item: Reaction = {
      key,
      name,
      script: code,
      trigger: path(f.trigger.trim()),
      writes,
      fireOnStartup: f.fireOnStartup,
    };
    if (f.deadband.trim()) {
      item.deadband = numeric(f.deadband);
      if (item.deadband < 0) throw Error('Зона нечувствительности должна быть неотрицательной.');
    }
    return { ...c, reactions: replace(c.reactions, key, item) };
  }
  const level = Number(f.level);
  if (!remove && (!Number.isInteger(level) || level < LEVEL_MIN || level > LEVEL_MAX))
    throw Error('Уровень оператора от ' + LEVEL_MIN + ' до ' + LEVEL_MAX + '.');
  const actions = replace(
    c.actions,
    key,
    remove
      ? undefined
      : { key, name, level, script: code, inMenu: f.inMenu, args: declarations(f.args) },
  );
  checkCalls(c, actions);
  return { ...c, actions };
}
