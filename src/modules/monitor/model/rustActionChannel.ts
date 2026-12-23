import { encodeClientFrame } from './rustClientFrame';
import type { ActionArg, ServerFrame } from '@/shared/contracts/rust';
import { COMMAND_TIMEOUT_MS, WRITE_VALUES_MAX } from '@/shared/contracts/rust/constants';

export type ActionReply = Extract<ServerFrame, { type: 'actionResult' }>;
export const uncertain =
  'Результат не подтверждён. Команда могла выполниться. Проверьте состояние перед повтором.';

export function actionChannel(send: (frame: string) => void) {
  let pending:
    | {
        id: string;
        resolve: (frame: ActionReply) => void;
        reject: (error: Error) => void;
        timer: ReturnType<typeof setTimeout>;
      }
    | undefined;
  function cancel() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.reject(new Error(uncertain));
    pending = undefined;
  }
  return {
    cancel,
    receive(frame: ActionReply) {
      if (!pending || pending.id !== frame.requestId) return;
      clearTimeout(pending.timer);
      pending.resolve(frame);
      pending = undefined;
    },
    async execute(actionId: string, args: ActionArg[]) {
      if (pending) throw new Error('Дождитесь результата предыдущего действия');
      // getRandomValues доступен и на HTTP-стенде.
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('');
      const frame = encodeClientFrame({ type: 'action', requestId: id, actionId, args });
      return new Promise<ActionReply>((resolve, reject) => {
        pending = {
          id,
          resolve,
          reject,
          timer: setTimeout(cancel, COMMAND_TIMEOUT_MS * WRITE_VALUES_MAX + 10000),
        };
        try {
          send(frame);
        } catch {
          cancel();
        }
      });
    },
  };
}
