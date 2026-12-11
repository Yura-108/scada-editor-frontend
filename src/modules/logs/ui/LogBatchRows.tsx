'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchLogBatch, logsKeys } from '../api/logs';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';
import { formatServerTime } from '@/shared/lib/serverTime';
import { countOf } from '@/shared/lib/plural';
import type { LogEntry } from '../types/logs.type';
import { parseLogKind, type ParamTypeName } from '../lib/describeLog';
import { journalTd } from './journalUi';
import { LogRow, UndoCell } from './LogRow';

/**
 * Операция — записи одного действия (`batchId`) под одной строкой «Операция: N изменений»
 * (#14 п. 4). Раньше они шли отдельными строками, а связь была видна только по подсказке
 * кнопки. Свёрнута по умолчанию; «Отменить» — у заголовка, откатывает всю операцию.
 */
export function LogBatchRows({
  logs,
  typeName,
  onUndo,
}: {
  logs: LogEntry[];
  typeName: ParamTypeName;
  onUndo: (log: LogEntry) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = logs[0];
  const batchId = first.batchId ?? '';
  const rustBatch = first.backend === 'rust' && Boolean(batchId);
  const batch = useQuery({
    queryKey: logsKeys.batch(batchId),
    queryFn: () => fetchLogBatch(batchId),
    enabled: open && rustBatch,
  });
  const entries = batch.data ?? logs;
  const allUndone = entries.every((l) => l.undoneAt);
  const head =
    entries.find((entry) => !entry.undoneAt && (!rustBatch || !parseLogKind(entry).undo)) ?? first;
  const users = [...new Set(entries.map((l) => l.userName).filter(Boolean))].join(', ');

  return (
    <>
      <tr className={cn('align-top', allUndone && 'opacity-70')}>
        <td className={`${journalTd} whitespace-nowrap tabular-nums`}>
          {formatServerTime(first.createdAt)}
        </td>
        <td className={journalTd}>{users || '—'}</td>
        <td className={journalTd} colSpan={4}>
          <span className="inline-flex items-center gap-1">
            <IconButton
              icon={open ? ChevronDown : ChevronRight}
              label={open ? 'Свернуть операцию' : 'Показать изменения операции'}
              size="xs"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            />
            <button
              type="button"
              className="font-medium text-foreground hover:underline underline-offset-4"
              onClick={() => setOpen((v) => !v)}
            >
              Операция: {countOf(entries.length, 'изменение', 'изменения', 'изменений')}
            </button>
          </span>
        </td>
        <td className={`${journalTd} text-right`}>
          <UndoCell log={head} onUndo={onUndo} title="Отменить всю операцию — все её изменения" />
        </td>
      </tr>
      {open && rustBatch && (batch.isLoading || batch.isError) && (
        <tr>
          <td className={journalTd} colSpan={7}>
            {batch.isLoading ? (
              'Загрузка операции…'
            ) : (
              <button type="button" className="text-primary" onClick={() => void batch.refetch()}>
                Не удалось загрузить операцию. Повторить
              </button>
            )}
          </td>
        </tr>
      )}
      {open &&
        entries.map((log) => (
          <LogRow key={log.id} log={log} typeName={typeName} onUndo={onUndo} nested />
        ))}
    </>
  );
}
