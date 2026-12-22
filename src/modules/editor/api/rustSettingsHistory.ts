import { fetchRustVersionPage, readRustVersion } from '@/core/project';
import { readBackendError } from '@/core/access';
import { loadRustSettings, readSettings } from './rustProjectSettings';

const base = (id: number) => '/api/editor/history/settings/' + id;

export function settingsVersions(id: number, before?: number) {
  const params = new URLSearchParams({ limit: '30' });
  if (before !== undefined) params.set('beforeVersion', String(before));
  return fetchRustVersionPage(base(id), params);
}

async function content(response: Response) {
  const data = await readSettings(response);
  const summary = readRustVersion(data.version);
  if (
    !Number.isFinite(Date.parse(summary.created_at)) ||
    (data.document.addressPrefix !== undefined && typeof data.document.addressPrefix !== 'string')
  )
    throw new Error('Некорректная версия настроек проекта');
  return { document: data.document, summary };
}

export async function settingsPreview(id: number, selection: number | string) {
  const at = typeof selection === 'string';
  const suffix = at ? '/at?' + new URLSearchParams({ time: selection }) : '/versions/' + selection;
  const response = await fetch(base(id) + suffix, { cache: 'no-store' });
  if (at && response.status === 404) throw new Error('На этот момент нет сохранённых настроек.');
  if (!response.ok) throw new Error(await readBackendError(response));
  const result = await content(response);
  if (
    at
      ? !(Date.parse(result.summary.created_at) <= Date.parse(selection))
      : result.summary.version_no !== selection
  )
    throw new Error('Сервер вернул другую версию настроек.');
  return result;
}

export async function restoreSettings(
  id: number,
  source: number,
  current: number,
  allowed: () => boolean,
) {
  const stale = 'Настройки изменились. Откройте настройки проекта заново.';
  if (!allowed() || source >= current) throw new Error(stale);
  const latest = await loadRustSettings(id);
  if (!allowed() || latest.version.versionNo !== current) throw new Error(stale);
  const uncertain = 'Проверьте текущую версию настроек перед повторной попыткой.';
  const response = await fetch(base(id) + '/restore/' + source, { method: 'POST' }).catch(() => {
    throw new Error(uncertain);
  });
  if (!response.ok)
    throw new Error(
      (await readBackendError(response)) + (response.status >= 500 ? ' ' + uncertain : ''),
    );
  try {
    const { summary } = await content(response);
    if (
      summary.kind === 'RESTORE' &&
      summary.restored_from === source &&
      summary.version_no > current
    )
      return summary.version_no;
  } catch {
    // POST уже принят. Повторять его автоматически нельзя.
  }
  throw new Error('Сервер принял восстановление. ' + uncertain);
}
