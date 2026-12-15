import type { TagFrame } from '@/shared/contracts/rust';
type Receiver = (tags: TagFrame[]) => void;
const receivers = new Map<number, Receiver>();
export function watchTrends(project: number, receive: Receiver) {
  receivers.set(project, receive);
  return () => {
    if (receivers.get(project) === receive) receivers.delete(project);
  };
}
// Получаем каждую смену значения до объединения обновлений одного кадра браузера.
export function publishTrends(project: number, tags: TagFrame[]) {
  receivers.get(project)?.(tags);
}
export function livePoint(tag: TagFrame, now: number) {
  const v = tag.value;
  return {
    tag: tag.path,
    ts: tag.ts ?? now,
    value:
      tag.quality !== 'good'
        ? null
        : typeof v === 'boolean'
          ? Number(v)
          : typeof v === 'number'
            ? v
            : null,
  };
}
