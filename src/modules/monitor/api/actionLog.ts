import { describeDenial, isAccessDenial } from '@/core/access';

import type { ActionLogKind } from '@/shared/contracts/rust/ActionLogKind';
import { fetchRustActionLog } from './rustActionLog';
export type ActionKind = ActionLogKind | 'PROCEDURE' | 'PROPERTY_WRITE';

export const ACTION_KIND_LABEL: Record<ActionKind, string> = {
  INTERNAL_WRITE: 'Внутренняя запись',
  ACTION: 'Действие',
  PROCEDURE: 'Процедура',
  TAG_WRITE: 'Запись тегов',
  // Инспектор объектов: значение локального свойства (без тега), docs/contract/2026-10-01-object-inspector-contract.md.
  PROPERTY_WRITE: 'Запись свойства',
};

export interface ActionLogRecord {
  /** ISO-8601. */
  ts: string;
  username: string | null;
  projectId: number | null;
  kind: ActionKind | string;
  rust?: boolean;
  componentId: string | number | null;
  component: string | null;
  /** Имя скрипта (ACTION), «операция рецепт» (PROCEDURE); null у TAG_WRITE. */
  target: string | null;
  /**
   * Что пытались записать: у TAG_WRITE — `{tag, value}`, у PROPERTY_WRITE — `{property, value}`
   * (id свойства: имени в журнале нет). У ACTION — аргументы действия `{arg, value}`
   * (docs/contract/2026-10-02-action-args-contract.md), null — запуск без аргументов.
   */
  tags: { tag?: string; property?: number; arg?: string; value: unknown }[] | null;
  outcome: 'OK' | 'ERROR' | string;
  /** Текст ошибки; у TAG_WRITE — теги, которые контроллер не подтвердил. */
  error: string | null;
}

export interface ActionLogFilter {
  rust?: boolean;
  from: number;
  to: number;
  projectId?: number | null;
  username?: string;
  kind?: ActionKind | '';
}

/** Одна страница журнала, новые сверху. */
export async function fetchActionLog(
  filter: ActionLogFilter,
  page: number | string,
  size: number,
  signal?: AbortSignal,
): Promise<{ rows: ActionLogRecord[]; next?: number | string }> {
  if (filter.rust)
    return fetchRustActionLog(filter, typeof page === 'string' ? page : undefined, size, signal);
  if (typeof page !== 'number') throw new Error('Некорректная страница');
  const q = new URLSearchParams({
    from: new Date(filter.from).toISOString(),
    to: new Date(filter.to).toISOString(),
    page: String(page),
    size: String(size),
  });
  if (filter.projectId != null) q.set('projectId', String(filter.projectId));
  if (filter.username?.trim()) q.set('username', filter.username.trim());
  if (filter.kind) q.set('kind', filter.kind);

  const res = await fetch(`/api/runtime/actions?${q}`, { signal });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      message?: string;
      error?: string;
    } | null;
    // Только доступные проекты: отказ — `{error: "FORBIDDEN", reason}`, его переводим.
    if (isAccessDenial(body)) throw new Error(describeDenial(body));
    throw new Error(body?.message || body?.error || `Журнал недоступен (${res.status})`);
  }
  const data = await res.json().catch(() => []);
  const rows = Array.isArray(data) ? (data as ActionLogRecord[]) : [];
  return { rows, next: rows.length === size ? page + 1 : undefined };
}
