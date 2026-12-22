import { fetchRustVersionPage, readRustVersion } from '@/core/project';
import { readTable, tableRequest, tableContent } from './rustTables';
import { draftOf } from '../lib/rustTable';

const base = (id: number) => '/api/editor/history/data-tables/' + id;
const query = (project: number) => new URLSearchParams({ project_id: String(project) });
export function tableVersions(project: number, id: number, before?: number) {
  const params = query(project);
  params.set('limit', '30');
  if (before !== undefined) params.set('beforeVersion', String(before));
  return fetchRustVersionPage(base(id), params);
}

export async function tablePreview(project: number, id: number, selection: number | string) {
  const params = query(project);
  if (typeof selection === 'string') params.set('time', selection);
  const path = typeof selection === 'string' ? '/at' : '/versions/' + selection;
  const response = await tableRequest(base(id) + path + '?' + params);
  const { version, document } = await tableContent(response);
  const summary = readRustVersion(version);
  const time = Date.parse(summary.created_at);
  if (
    !Number.isFinite(time) ||
    (typeof selection === 'string'
      ? !(time <= Date.parse(selection))
      : summary.version_no !== selection)
  )
    throw new Error('Сервер вернул другую версию таблицы.');
  return { summary, document: draftOf(document) };
}

export async function restoreTable(
  project: number,
  id: number,
  source: number,
  current: number,
  allowed: () => boolean,
) {
  const stale = 'Таблица или права изменились. Обновите список таблиц.';
  if (!allowed() || source < 1 || source >= current) throw new Error(stale);
  const latest = await readTable(project, id);
  if (!allowed() || latest.version.versionNo !== current) throw new Error(stale);
  const response = await tableRequest(
    base(id) + '/restore/' + source + '?' + query(project),
    'POST',
  );
  try {
    const { version, document } = await tableContent(response);
    const summary = readRustVersion(version);
    if (
      summary.kind === 'RESTORE' &&
      summary.restored_from === source &&
      summary.version_no > current
    )
      return { id, version: summary.version_no, draft: draftOf(document), dirty: false };
  } catch {
    // После успешного POST повтор запрещён даже при повреждённом теле ответа.
  }
  throw new Error('Сервер принял восстановление. Обновите список и проверьте версию таблицы.');
}
