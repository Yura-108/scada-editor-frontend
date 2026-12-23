import { z } from 'zod';
import type { ClientFrame } from '@/shared/contracts/rust/ClientFrame';
import {
  ACTION_ARGS_MAX_BYTES,
  ARGS_MAX,
  SUBSCRIBE_EXTRA_TAGS_MAX,
} from '@/shared/contracts/rust/constants';

const identifier = z.string().min(1);
const argument = z.strictObject({
  name: identifier,
  value: z.union([z.boolean(), z.number(), z.string()]),
});
const clientFrame: z.ZodType<ClientFrame> = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('subscribeScene'),
    sceneId: identifier,
    tags: z.array(identifier).max(SUBSCRIBE_EXTRA_TAGS_MAX).optional(),
  }),
  z.strictObject({ type: z.literal('unsubscribeScene') }),
  z.strictObject({ type: z.literal('ping') }),
  z.strictObject({
    type: z.literal('action'),
    requestId: identifier.refine((id) => Array.from(id).length <= 64),
    actionId: identifier,
    args: z.array(argument).max(ARGS_MAX).optional(),
  }),
]);

/** Сервер молча пропускает неразборные кадры. Проверяем до запуска таймера команды. */
export function encodeClientFrame(input: ClientFrame): string {
  const result = clientFrame.safeParse(input);
  if (!result.success) throw new Error('Некорректные данные WebSocket. Команда не отправлена.');
  const frame = result.data;
  if (
    frame.type === 'action' &&
    frame.args &&
    new TextEncoder().encode(JSON.stringify(frame.args)).length > ACTION_ARGS_MAX_BYTES
  )
    throw new Error('Слишком большой объём аргументов. Команда не отправлена.');
  return JSON.stringify(frame);
}
