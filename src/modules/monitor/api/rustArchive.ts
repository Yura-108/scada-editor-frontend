import { z } from 'zod';
import { readBackendError } from '@/core/access';
import type { ArchivePoint, ArchiveStatus, ArchiveValues } from '@/shared/contracts/rust';
import { ARCHIVE_POINTS_DEFAULT, ARCHIVE_TAGS_MAX } from '@/shared/contracts/rust/constants';
import type { ArchiveSeries, TrendPoint } from '@/core/scene';

const timestamp = z.iso.datetime({ offset: true });
const point = z
  .object({ ts: timestamp, good: z.boolean(), value: z.union([z.number(), z.string()]).optional() })
  .refine((p) => !p.good || p.value !== undefined);
const archive: z.ZodType<ArchiveValues> = z.object({
  from: timestamp,
  to: timestamp,
  series: z.array(
    z.object({
      tag: z.string(),
      initial: point.optional(),
      points: z.array(point),
      aggregated: z.boolean(),
    }),
  ),
});
const count = z.int().nonnegative();
const status: z.ZodType<ArchiveStatus> = z.object({
  enabled: z.boolean(),
  settingsReady: z.boolean(),
  settingsCount: count,
  queueSize: count,
  queueCapacity: count,
  dropped: count,
  rejected: count,
  lastFlushAt: timestamp.optional(),
  lastError: z.string().optional(),
  partitions: z.array(z.string()),
});
async function get(path: string, signal: AbortSignal) {
  const response = await fetch('/api/runtime/rust/' + path, { signal, cache: 'no-store' });
  if (!response.ok) {
    if (response.status === 503)
      throw new Error('Архив недоступен. Проверьте подключение архива к runtime.');
    if (response.status === 403)
      throw new Error('Нет доступа к проекту или тег отсутствует в prod-выпуске.');
    throw new Error(await readBackendError(response));
  }
  return response.json();
}
export async function archiveStatus(signal: AbortSignal) {
  const result = status.safeParse(await get('archive/status', signal));
  if (!result.success) throw new Error('Не удалось прочитать состояние архива');
  return result.data;
}
export function chartPoint(p: ArchivePoint): TrendPoint {
  return { ts: Date.parse(p.ts), value: p.good && typeof p.value === 'number' ? p.value : null };
}
export function chartSeries(data: ArchiveValues) {
  return new Map<string, ArchiveSeries>(
    data.series.map((s) => [
      s.tag,
      {
        tag: s.tag,
        aggregated: s.aggregated,
        initial: s.initial ? chartPoint(s.initial) : null,
        points: s.points.map(chartPoint),
      },
    ]),
  );
}
export async function archiveValues(
  project: number,
  paths: string[],
  start: number,
  end: number,
  signal: AbortSignal,
  maxPoints = ARCHIVE_POINTS_DEFAULT,
): Promise<ArchiveValues> {
  if (!(start < end) || !paths.length) throw new Error('Выберите теги и период');
  const from = new Date(start).toISOString(),
    to = new Date(end).toISOString();
  const series: ArchiveValues['series'] = [];
  const unique = [...new Set(paths)];
  for (let i = 0; i < unique.length; i += ARCHIVE_TAGS_MAX) {
    const tags = unique.slice(i, i + ARCHIVE_TAGS_MAX);
    const query = new URLSearchParams({ from, to, maxPoints: String(maxPoints) });
    tags.forEach((tag) => query.append('tag', tag));
    const result = archive.safeParse(
      await get(`projects/${project}/archive/values?${query}`, signal),
    );
    if (
      !result.success ||
      Date.parse(result.data.from) !== start ||
      Date.parse(result.data.to) !== end ||
      result.data.series.length !== tags.length
    )
      throw new Error('Архив вернул неверный период или состав серий');
    for (const [index, s] of result.data.series.entries()) {
      let last = start;
      if (s.tag !== tags[index] || (s.initial && Date.parse(s.initial.ts) >= start))
        throw new Error('Неверная серия архива');
      for (const p of s.points) {
        const ts = Date.parse(p.ts);
        if (ts < last || ts > end) throw new Error('Неверный порядок точек архива');
        last = ts;
      }
      series.push(s);
    }
  }
  return { from, to, series };
}
