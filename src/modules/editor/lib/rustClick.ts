import type { CallExpression, Node, ObjectExpression } from 'acorn';
import { MENU_ITEMS_MAX } from '@/shared/contracts/rust/constants';
import type { Action } from '@/shared/contracts/rust/Action';

function fields(obj: ObjectExpression) {
  const result = new Map<string, Node>();
  for (const p of obj.properties) {
    if (p.type !== 'Property' || p.computed || p.method || p.kind !== 'init') return null;
    const name =
      p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' ? p.key.value : null;
    if (typeof name !== 'string') return null;
    result.set(name, p.value);
  }
  return result;
}
function checkAction(actions: Action[], name?: Node, args?: Node) {
  if (name?.type !== 'Literal' || !('value' in name) || typeof name.value !== 'string')
    return 'Укажите имя действия строкой в кавычках';
  const action = actions.find((a) => a.name === name.value);
  if (!action) return 'В компоненте нет действия «' + name.value + '»';
  if (!args) return;
  const values = args.type === 'ObjectExpression' ? fields(args as ObjectExpression) : null;
  if (!values) return 'Аргументы действия должны быть объектом с обычными ключами';
  for (const [key, value] of values) {
    const arg = action.args.find((a) => a.name === key);
    if (!arg) return 'Неизвестный аргумент «' + key + '»';
    if (value.type !== 'Literal' || !('value' in value)) continue;
    const v = value.value;
    const valid =
      arg.valueType === 'int'
        ? Number.isSafeInteger(v)
        : arg.valueType === 'float'
          ? Number.isFinite(v)
          : typeof v === (arg.valueType === 'bool' ? 'boolean' : 'string');
    if (!valid) return 'Проверьте тип аргумента «' + key + '»';
    if (typeof v === 'number' && (v < (arg.min ?? -Infinity) || v > (arg.max ?? Infinity)))
      return 'Значение вне диапазона для «' + key + '»';
  }
}
export function checkClick(call: CallExpression, actions: Action[]) {
  if (call.callee.type !== 'Identifier') return;
  const [first, second] = call.arguments;
  if (call.callee.name === 'runAction') return checkAction(actions, first, second);
  if (call.callee.name !== 'showMenu') return;
  if (first?.type !== 'ArrayExpression' || first.elements.length > MENU_ITEMS_MAX)
    return 'Передайте showMenu массив непосредственно в вызове, до ' + MENU_ITEMS_MAX + ' пунктов';
  for (const item of first.elements) {
    const props = item?.type === 'ObjectExpression' ? fields(item) : null;
    if (!props?.has('label')) return 'Задайте пункт меню объектом с label и action';
    const issue = checkAction(actions, props.get('action'), props.get('args'));
    if (issue) return issue;
  }
}
