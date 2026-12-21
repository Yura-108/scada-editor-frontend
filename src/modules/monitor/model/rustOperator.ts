import type {
  ActionArg,
  ArgDecl,
  MonitorAction,
  MonitorComponent,
  InspectorObject,
  WriteResult,
  Value,
  WriteStatus,
  GestureKind,
} from '@/shared/contracts/rust';
import { DIRECT_WRITE_LEVEL } from '@/shared/contracts/rust/constants';
import { uncertain, type ActionReply } from './rustActionChannel';

export type Choice = {
  node: MonitorComponent;
  action: MonitorAction;
  args: ActionArg[];
  gesture?: GestureKind;
};
export function choices(root: MonitorComponent) {
  const items: Choice[] = [];
  function visit(node: MonitorComponent) {
    for (const action of node.actions) {
      if (action.inMenu) items.push({ node, action, args: [] });
      for (const { on, run } of node.gestures ?? []) {
        if (run.kind === 'action' && run.action === action.key)
          items.push({ node, action, args: run.args ?? [], gesture: on });
      }
    }
    node.children.forEach(visit);
  }
  visit(root);
  return items;
}
export function findNode(root: MonitorComponent, id: string): MonitorComponent | undefined {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
}
export function writable(node: MonitorComponent, obj: InspectorObject | undefined, level: number) {
  const fields = new Map<string, ArgDecl>();
  if (obj && node.id !== obj.id) return [];
  function add(tag: ArgDecl & { path: string }, min: number | undefined) {
    if (typeof min === 'number' && min >= 1 && level >= min)
      fields.set(tag.path, {
        name: tag.path,
        label: tag.label ?? tag.name,
        valueType: tag.valueType,
      });
  }
  if (!obj) {
    node.properties.forEach((tag) => add(tag, DIRECT_WRITE_LEVEL));
    node.internalTags.forEach((tag) => add(tag, tag.operatorLevel));
  } else
    for (const tag of obj.tags) {
      const matches = (t: { path: string; name: string; valueType: string }) =>
        t.path === tag.path && t.name === tag.name && t.valueType === tag.valueType;
      if (tag.internal) add(tag, node.internalTags.find(matches)?.operatorLevel);
      else if (node.properties.some(matches)) add(tag, DIRECT_WRITE_LEVEL);
    }
  return [...fields.values()];
}
export function parseValue(field: ArgDecl, raw: string | undefined): Value {
  if (raw === undefined) throw new Error('Укажите значение');
  if (field.valueType === 'string') return raw;
  if (field.valueType === 'bool') {
    if (raw === 'true' || raw === 'false') return raw === 'true';
    throw new Error('Выберите логическое значение');
  }
  const value = raw.trim().replace(',', '.');
  if (
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) ||
    !Number.isFinite(Number(value))
  )
    throw new Error('Введите число');
  const n = Number(value);
  if (field.valueType === 'int' && (!/^[+-]?\d+$/.test(value) || !Number.isSafeInteger(n)))
    throw new Error('Введите целое число в безопасном диапазоне');
  if (field.min != null && n < field.min) throw new Error('Минимум ' + field.min);
  if (field.max != null && n > field.max) throw new Error('Максимум ' + field.max);
  return n;
}
export class ArgumentError extends Error {
  constructor(readonly issues: NonNullable<ActionReply['errors']>) {
    super(
      issues.map((e) => [e.field, e.message].filter(Boolean).join(' — ')).join('\n') ||
        'Проверьте аргументы',
    );
  }
  fields(args: ActionArg[]) {
    const result = new Map<string, string>();
    for (const e of this.issues) {
      const match = /^args\[(\d+)\]\.(value|name)$/.exec(e.field);
      const arg = match && args[Number(match[1])];
      if (arg) result.set(arg.name, e.message);
    }
    return result;
  }
}
export function actionResults(reply: ActionReply): WriteResult[] {
  switch (reply.status) {
    case 'ok':
      if (
        Array.isArray(reply.results) &&
        reply.results.every((r) => typeof r?.path === 'string' && typeof r.status === 'string')
      )
        return reply.results;
      break;
    case 'denied':
      throw new Error(
        reply.requiredLevel ? 'Нужен уровень ' + reply.requiredLevel : 'Нет права управления',
      );
    case 'duplicate':
      throw new Error('Повторное действие отклонено');
    case 'unknown_action':
      throw new Error('Действия нет в текущем выпуске. Дождитесь обновления схемы.');
    case 'invalid':
      throw new ArgumentError(reply.errors ?? []);
    case 'failed':
      throw new Error(reply.message || 'Действие не выполнено');
  }
  throw new Error(uncertain);
}
const labels: Record<WriteStatus, string> = {
  APPLIED: 'Подтверждено',
  REJECTED_INVALID: 'Ошибка команды',
  REJECTED_UNKNOWN_TAG: 'Неизвестный тег',
  REJECTED_NOT_WRITABLE: 'Только чтение',
  REJECTED_TYPE_MISMATCH: 'Неверный тип',
  REJECTED_OUT_OF_RANGE: 'Вне допустимого диапазона',
  REJECTED_EXPIRED: 'Команда устарела',
  REJECTED_PROTOCOL_UNSUPPORTED: 'Протокол не поддерживает запись',
  FAILED_NO_CONNECTION: 'Нет связи с контроллером',
  FAILED_WRITE: 'Ошибка записи',
  FAILED_NOT_APPLIED: 'Обратное чтение дало другое значение',
  GATEWAY_UNKNOWN: 'Неизвестный ответ шлюза',
  NOT_DELIVERED: 'Команда не доставлена',
  NO_CONFIRMATION: uncertain,
};
export function resultLabel(result: WriteResult) {
  return [
    labels[result.status] ?? uncertain,
    result.message,
    result.appliedValue === undefined ? '' : 'Получено ' + JSON.stringify(result.appliedValue),
  ]
    .filter(Boolean)
    .join(' · ');
}
