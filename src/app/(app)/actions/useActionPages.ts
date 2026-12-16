import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchActionLog, type ActionLogFilter, type ActionLogRecord } from '@/modules/monitor';

export function useActionPages(rust: boolean, openedAt: number) {
  const [requested, setRequested] = useState(false);
  const [rows, setRows] = useState<ActionLogRecord[]>([]);
  const [next, setNext] = useState<number | string>();
  const [loading, setLoading] = useState(!rust);
  const [error, setError] = useState<string | null>(null);
  const filterRef = useRef<ActionLogFilter | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);

  const clear = useCallback(() => {
    ctrlRef.current?.abort();
    filterRef.current = null;
    setRequested(false);
    setRows([]);
    setNext(undefined);
    setLoading(false);
    setError(null);
  }, []);

  const request = useCallback(
    (filter: ActionLogFilter, page: number | string) => {
      ctrlRef.current?.abort();
      const ctrl = new AbortController();
      ctrlRef.current = ctrl;
      filterRef.current = filter;
      fetchActionLog(filter, page, 100, ctrl.signal)
        .then((result) => {
          if (ctrl.signal.aborted) return;
          setRows((prev) => (page === 0 ? result.rows : [...prev, ...result.rows]));
          setNext(result.next);
        })
        .catch((e: unknown) => {
          if (ctrl.signal.aborted) return;
          if (rust) clear();
          setError(e instanceof Error ? e.message : 'Журнал недоступен');
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false);
        });
    },
    [rust, clear],
  );

  useEffect(() => {
    if (!rust) request({ from: openedAt - 24 * 3600_000, to: openedAt }, 0);
    return () => ctrlRef.current?.abort();
  }, [openedAt, request, rust]);

  function applyFilter(filter: ActionLogFilter) {
    clear();
    if (!(filter.from < filter.to)) {
      setError('Начало периода должно быть раньше конца');
      return;
    }
    if (rust && filter.projectId == null) {
      setError('Выберите проект');
      return;
    }
    setRequested(true);
    setLoading(true);
    request({ ...filter, rust }, 0);
  }
  function more() {
    if (!filterRef.current || next === undefined || loading) return;
    setLoading(true);
    setError(null);
    request(filterRef.current, next);
  }
  return { requested, rows, loading, error, clear, applyFilter, more, hasMore: next !== undefined };
}
