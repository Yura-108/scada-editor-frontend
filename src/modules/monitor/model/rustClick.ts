import { z } from 'zod';
import type { MonitorComponent, SceneLink } from '@/shared/contracts/rust';
import { MENU_ITEMS_MAX } from '@/shared/contracts/rust/constants';
import { parseValue, type Choice } from './rustOperator';

const name = z.string().refine((value) => !!value.trim());
const args = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));
const action = z.strictObject({ action: name, args: args.optional() });
const response = z.discriminatedUnion('kind', [
  action.extend({ kind: z.literal('action') }),
  z.strictObject({
    kind: z.literal('scene'),
    scene: name,
    params: z.record(z.string(), z.string()),
  }),
  z.strictObject({
    kind: z.literal('menu'),
    items: z
      .array(action.extend({ label: name }))
      .min(1)
      .max(MENU_ITEMS_MAX),
  }),
]);

export type MenuChoice = { label: string; choice: Choice };
type Result =
  | { kind: 'scene'; link: SceneLink }
  | { kind: 'action'; choice: Choice }
  | { kind: 'menu'; items: MenuChoice[] };

export function clickResult(node: MonitorComponent, raw: unknown): Result | null {
  if (raw === null) return null;
  const parsed = response.safeParse(raw);
  if (!parsed.success) throw new Error('Ошибка скрипта нажатия. Проверьте код и параметры вызова.');
  const data = parsed.data;
  if (data.kind === 'scene')
    return {
      kind: 'scene',
      link: {
        scene: data.scene,
        args: Object.entries(data.params).map(([param, value]) => ({ param, value })),
      },
    };
  function choice(item: z.infer<typeof action>): Choice {
    const matches = node.actions.filter((a) => a.name === item.action);
    if (matches.length !== 1)
      throw new Error('Действие «' + item.action + '» не найдено у компонента.');
    const [target] = matches;
    const fixed = Object.entries(item.args ?? {}).map(([name, value]) => {
      const field = target.args.find((a) => a.name === name);
      if (!field) throw new Error('Неизвестный аргумент «' + name + '».');
      if (parseValue(field, String(value)) !== value)
        throw new Error('Неверный тип аргумента «' + name + '».');
      return { name, value };
    });
    return { node, action: target, args: fixed };
  }
  if (data.kind === 'action') return { kind: 'action', choice: choice(data) };
  return {
    kind: 'menu',
    items: data.items.map((item) => ({ label: item.label, choice: choice(item) })),
  };
}
