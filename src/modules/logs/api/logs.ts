import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { toServerTime } from '@/shared/lib/serverTime';
import { readBackendError } from '@/core/access';
import type { LogEntry } from '../types/logs.type';
import type { LogsRange } from '../model/logsFilterStore';

export const logsKeys = {
  all: ['logs'] as const,
  batch: (batchId: string) => ['logs', 'batch', batchId] as const,
  range: (range: LogsRange) => ['logs', range.from, range.to] as const,
};

const fetchLogs = async ({ from, to }: LogsRange): Promise<LogEntry[]> => {
  // Поля фильтра — местное время, журнал на сервере — UTC без пояса (см. shared/lib/serverTime).
  const params = new URLSearchParams({
    from: toServerTime(new Date(from)),
    to: toServerTime(new Date(to)),
  });
  const response = await fetch(`/api/logs?${params}`);
  if (!response.ok) {
    throw new Error(await readBackendError(response));
  }
  const data = await response.json();
  return Array.isArray(data) ? data : [];
};

/**
 * Записи журнала за отправленный период. Сам по себе не перечитывается (`staleTime: Infinity`):
 * свежие данные — по «Показать» или после отмены записи. Пока грузится новый период, на экране
 * остаются записи прежнего (`keepPreviousData`), как и до перевода на Query.
 */
export function useLogs(range: LogsRange | null) {
  return useQuery({
    queryKey: range ? logsKeys.range(range) : logsKeys.all,
    queryFn: () => fetchLogs(range as LogsRange),
    enabled: range != null,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
}

export async function fetchLogBatch(batchId: string): Promise<LogEntry[]> {
  const response = await fetch(`/api/logs/batch/${encodeURIComponent(batchId)}`);
  if (!response.ok) throw new Error(await readBackendError(response));
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error('Сервер вернул некорректный состав операции');
  return data;
}

export async function undoLogRequest(log: LogEntry) {
  const response =
    log.batchId != null
      ? await fetch(`/api/logs/batch/${encodeURIComponent(log.batchId)}`, { method: 'POST' })
      : await fetch('/api/logs/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(log.id),
        });
  if (!response.ok) throw new Error(await readBackendError(response));
  if (log.backend === 'rust' && log.batchId == null) {
    const data: { failed?: unknown } | null = await response.json().catch(() => null);
    if (!Array.isArray(data?.failed)) throw new Error('Сервер не подтвердил отмену записи');
    if (data.failed.length)
      throw new Error(
        'Запись не отменена. Она могла быть уже отменена или недоступна для изменения.',
      );
  }
}
