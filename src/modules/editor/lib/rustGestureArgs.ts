import type { Action } from '@/shared/contracts/rust/Action';
import type { ActionArg } from '@/shared/contracts/rust/ActionArg';
import type { SceneArg } from '@/shared/contracts/rust/SceneArg';

export function readGestureArgs(raw: string, target: 'openScene'): SceneArg[];
export function readGestureArgs(raw: string, target: Action): ActionArg[];
export function readGestureArgs(raw: string, target: 'openScene' | Action) {
  const fail = (): never => {
    throw new Error('Проверьте JSON, имена и типы параметров события.');
  };
  let list: unknown;
  try {
    list = JSON.parse(raw.trim() || '[]');
  } catch {
    return fail();
  }
  if (!Array.isArray(list)) return fail();
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object' || Object.keys(item).length !== 2) return fail();
    const name = target === 'openScene' ? item.param : item.name;
    if (typeof name !== 'string' || !name.trim() || seen.has(name)) return fail();
    seen.add(name);
    const v = item.value;
    if (target === 'openScene') {
      if (typeof v !== 'string' || !v.trim() || v.includes('.')) return fail();
      continue;
    }
    const arg = target.args.find((a) => a.name === name);
    if (!arg) return fail();
    if (arg.valueType === 'bool') {
      if (typeof v !== 'boolean') return fail();
    } else if (arg.valueType === 'string') {
      if (typeof v !== 'string') return fail();
    } else if (
      !Number.isFinite(v) ||
      (arg.valueType === 'int' && !Number.isSafeInteger(v)) ||
      (arg.min !== undefined && v < arg.min) ||
      (arg.max !== undefined && v > arg.max)
    )
      return fail();
  }
  return list;
}
