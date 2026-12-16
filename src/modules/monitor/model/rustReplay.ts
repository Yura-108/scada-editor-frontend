import type {
  ArchivePoint,
  MonitorComponent,
  ReplayChange,
  TagFrame,
  ReplayRequest,
} from '@/shared/contracts/rust';
import { REPLAY_TAGS_MAX } from '@/shared/contracts/rust/constants';
import { replayPage } from '../api/rustReplay';
export function replayFields(root: MonitorComponent) {
  const bool = new Set<string>(),
    internal = new Set<string>();
  function visit(node: MonitorComponent) {
    for (const p of [...node.properties, ...node.internalTags])
      if (p.valueType === 'bool') bool.add(p.path);
    for (const tag of node.internalTags) internal.add(tag.path);
    node.children.forEach(visit);
  }
  visit(root);
  return { bool, internal };
}
export function replayFrame(
  path: string,
  p: ArchivePoint,
  fields: ReturnType<typeof replayFields>,
): TagFrame {
  const isBool = fields.bool.has(path);
  const good = p.good && p.value !== undefined && (!isBool || p.value === 0 || p.value === 1);
  return {
    path,
    ts: Date.parse(p.ts),
    quality: good ? 'good' : 'bad',
    value: good ? (isBool ? p.value === 1 : (p.value ?? null)) : null,
    internal: fields.internal.has(path),
  };
}
// Пока есть next, последняя миллисекунда страницы может быть неполной.
// Отдаём изменения только после получения всех точек до выбранного момента включительно.
export function replayReader(
  project: number,
  tags: string[],
  start: number,
  end: number,
  signal: AbortSignal,
) {
  if (!tags.length || tags.length > REPLAY_TAGS_MAX)
    throw new Error(`Выберите схему с числом тегов от 1 до ${REPLAY_TAGS_MAX}`);
  const allowed = new Set(tags);
  const request: ReplayRequest = {
    tags,
    from: new Date(start).toISOString(),
    to: new Date(end).toISOString(),
  };
  const seen = new Set<string>();
  let queue: ReplayChange[] = [];
  let index = 0;
  let last = start,
    done = false,
    first = true,
    cursor = start;
  return async function advance(until: number) {
    if (until < cursor || until > end) throw new Error('Курсор вне интервала');
    const batch: ReplayChange[] = [];
    function drain() {
      while (index < queue.length && Date.parse(queue[index].ts) <= until)
        batch.push(queue[index++]);
    }
    drain();
    while (!done && last <= until) {
      signal.throwIfAborted();
      const page = await replayPage(project, request, signal);
      signal.throwIfAborted();
      for (const [tag, p] of Object.entries(page.initial)) {
        if (!first || !allowed.has(tag) || Date.parse(p.ts) > start)
          throw new Error('Неверные начальные значения архива');
        batch.push({ ...p, tag });
      }
      first = false;
      for (const p of page.changes) {
        const ts = Date.parse(p.ts);
        if (!allowed.has(p.tag) || ts < last || ts > end)
          throw new Error('Изменения не соответствуют запросу архива');
        last = ts;
      }
      queue = page.changes;
      index = 0;
      drain();
      done = !page.next;
      if (page.next) {
        if (!page.changes.length || seen.has(page.next))
          throw new Error('Курсор архива не продвинулся');
        seen.add(page.next);
        request.after = page.next;
      }
    }

    cursor = until;
    return { batch, empty: done && index === queue.length && !batch.length };
  };
}
