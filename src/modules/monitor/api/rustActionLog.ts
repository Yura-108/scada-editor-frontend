import type { ActionLogPage } from '@/shared/contracts/rust/ActionLogPage';
import type { ActionLogQuery } from '@/shared/contracts/rust/ActionLogQuery';
import type { ActionLogFilter, ActionLogRecord } from './actionLog';

export async function fetchRustActionLog(
  filter: ActionLogFilter,
  after: string | undefined,
  limit: number,
  signal?: AbortSignal,
) {
  const { projectId, kind } = filter;
  if (projectId == null) throw new Error('Выберите проект');
  if (kind === 'PROPERTY_WRITE' || kind === 'PROCEDURE')
    throw new Error('Неизвестный вид действия');
  const query: ActionLogQuery = {
    from: new Date(filter.from).toISOString(),
    to: new Date(filter.to).toISOString(),
    username: filter.username?.trim() || undefined,
    kind: kind || undefined,
    limit,
    after,
  };
  const q = new URLSearchParams({ projectId: String(projectId) });
  for (const [key, value] of Object.entries(query))
    if (value !== undefined) q.set(key, String(value));
  const res = await fetch(`/api/runtime/actions?${q}`, { signal, cache: 'no-store' });
  if (!res.ok) {
    if (res.status === 403) throw new Error('Нет доступа к журналу этого проекта');
    if (res.status === 409)
      throw new Error(
        'Проект не назначен ни одному экземпляру runtime. Обратитесь к администратору.',
      );
    if (res.status === 404) throw new Error('Проект не найден');
    if (res.status === 400) throw new Error('Проверьте фильтры и запросите журнал заново');
    if (res.status === 401) throw new Error('Сеанс истёк. Войдите снова');
    throw new Error(`Журнал недоступен (${res.status})`);
  }
  const page: ActionLogPage = await res.json().catch(() => null);
  if (
    !Array.isArray(page?.entries) ||
    (page.next !== undefined &&
      (!page.next || typeof page.next !== 'string' || page.next === after))
  )
    throw new Error('Некорректный ответ журнала');
  const rows = page.entries.map(
    (entry): ActionLogRecord => ({
      ...entry,
      rust: true,
      projectId,
      componentId: entry.componentId ?? null,
      component: entry.component ?? entry.componentId ?? null,
      target: entry.target ?? null,
      error: entry.error ?? null,
      tags: entry.tags.map(({ name, value }) =>
        entry.kind === 'ACTION' ? { arg: name, value } : { tag: name, value },
      ),
    }),
  );
  return { rows, next: page.next };
}
