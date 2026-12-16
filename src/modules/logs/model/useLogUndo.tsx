import React, { useCallback } from 'react';
import { toast } from 'sonner';
import { useDeviceTreeStore } from '@/core/devices';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { fetchLogBatch, undoLogRequest } from '../api/logs';
import type { LogEntry } from '../types/logs.type';
import { logRevertSummary, parseLogKind, type ParamTypeName } from '../lib/describeLog';

const SHOWN = 5;

/** Перед отменой Rust-пакета читаем его целиком, независимо от периода в журнале. */
export function useLogUndo(
  all: LogEntry[],
  typeName: ParamTypeName,
  refresh: () => Promise<unknown>,
) {
  return useCallback(
    async (log: LogEntry) => {
      if (log.backend === 'rust' && parseLogKind(log).undo) return;
      try {
        let members = [log];
        if (log.batchId != null) {
          const batch = log.backend === 'rust' ? await fetchLogBatch(log.batchId) : all;
          members = batch.filter(
            (entry) =>
              entry.batchId === log.batchId &&
              !entry.undoneAt &&
              (entry.backend !== 'rust' || !parseLogKind(entry).undo),
          );
          if (!members.length && log.backend === 'rust') {
            toast.info('В операции нет изменений, которые можно отменить');
            return;
          }
        }
        const lines = (members.length ? members : [log]).map((entry) =>
          logRevertSummary(entry, typeName),
        );

        const ok = await confirmModal({
          title:
            lines.length > 1
              ? `Отменить операцию — ${lines.length} изменений?`
              : 'Отменить изменение?',
          description: (
            <div className="space-y-2">
              <p>Вернётся:</p>
              <ul className="list-disc space-y-1 pl-5">
                {lines.slice(0, SHOWN).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              {lines.length > SHOWN && <p>…и ещё {lines.length - SHOWN}.</p>}
            </div>
          ),
          confirmLabel: 'Отменить изменения',
          cancelLabel: 'Оставить',
          danger: true,
          wide: true,
        });
        if (!ok) return;

        await undoLogRequest(log);
        useDeviceTreeStore.getState().markStale();
        toast.success(
          lines.length > 1 ? `Операция отменена: ${lines.length} изменений` : 'Изменение отменено',
        );
        await refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Не удалось выполнить отмену');
        console.error('Ошибка при отмене:', error);
      }
    },
    [all, typeName, refresh],
  );
}
