import { z } from 'zod';
import { errorTextFromJson, readBackendError } from '@/core/access';
import type { ReplayPage, ReplayRequest } from '@/shared/contracts/rust';
import { REPLAY_PAGE_SIZE } from '@/shared/contracts/rust/constants';
const fields = {
  ts: z.iso.datetime({ offset: true }),
  good: z.boolean(),
  value: z.union([z.number(), z.string()]).optional(),
};
const valid = (p: { good: boolean; value?: number | string }) => !p.good || p.value !== undefined;
const schema: z.ZodType<ReplayPage> = z.object({
  initial: z.record(z.string(), z.object(fields).refine(valid)),
  changes: z.array(z.object({ ...fields, tag: z.string() }).refine(valid)).max(REPLAY_PAGE_SIZE),
  next: z.string().min(1).optional(),
});
export async function replayPage(project: number, request: ReplayRequest, signal: AbortSignal) {
  const response = await fetch(`/api/runtime/rust/projects/${project}/archive/replay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    cache: 'no-store',
    signal,
  });
  if (!response.ok) {
    if (response.status === 503)
      throw new Error('Архив недоступен. Проверьте подключение runtime.');
    if (response.status === 403)
      throw new Error(
        errorTextFromJson(
          response.status,
          await response.json().catch(() => null),
          'Нет доступа к проекту или тег отсутствует в текущем выпуске.',
        ),
      );
    throw new Error(await readBackendError(response));
  }
  const page = schema.safeParse(await response.json());
  if (!page.success) throw new Error('Некорректный ответ архива');
  return page.data;
}
