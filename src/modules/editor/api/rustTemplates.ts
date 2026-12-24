import { validateRustDocument } from '../lib/validateRustDocument';
import { errorTextFromBody } from '@/core/access';
import type { CurrentUser } from '@/shared/contracts/rust/CurrentUser';
import type { TemplateDocument } from '@/shared/contracts/rust/TemplateDocument';
import type { MoveTemplates } from '@/shared/contracts/rust/MoveTemplates';
import { groupError } from '../lib/rustTemplateGroups';
import type { VersionContent } from '@/shared/contracts/rust/VersionContent';
import type { VersionList } from '@/shared/contracts/rust/VersionList';
import type { UpgradeRequest } from '@/shared/contracts/rust/UpgradeRequest';
import type { SkippedScene } from '@/shared/contracts/rust/SkippedScene';
import type { UpgradeReport } from '@/shared/contracts/rust/UpgradeReport';
import type { AutobindReport } from '@/shared/contracts/rust/AutobindReport';
import { MODEL_FORMAT_VERSION, MOVE_TEMPLATES_MAX } from '@/shared/contracts/rust/constants';

export const rustTemplateListKey = ['rust-template-library'] as const;

const library = '/api/editor/rust/templates';
const project = (id: number) => `/api/editor/rust/projects/${id}`;
type TemplateRevision = VersionContent<TemplateDocument>;

export class MissingTemplateError extends Error {}

async function request(path: string, method = 'GET', body?: unknown) {
  const response = await fetch(path, {
    method,
    ...(body !== undefined && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (response.status === 404 && path === library + '/group')
    throw new MissingTemplateError(
      'Один из шаблонов удалён. Проверьте обновлённый список и повторите перенос.',
    );
  if (response.status === 409 && method === 'PUT')
    throw new Error(
      'Шаблон изменился на сервере. Скопируйте свои правки и сравните их с актуальной версией шаблона.',
    );
  if (!response.ok) throw new Error(errorTextFromBody(response.status, await response.text()));
  return response;
}
async function json<T>(path: string, method?: string, body?: unknown): Promise<T> {
  return (await request(path, method, body)).json() as Promise<T>;
}
async function revision(path: string, method?: string, body?: unknown): Promise<TemplateRevision> {
  const result = await json<TemplateRevision>(path, method, body);
  if (
    !Number.isSafeInteger(result?.version?.versionNo) ||
    result.version.versionNo < 1 ||
    result.document?.v !== MODEL_FORMAT_VERSION ||
    typeof result.document?.name !== 'string' ||
    !result.document?.root
  ) {
    throw new Error('Шлюз вернул некорректный документ шаблона');
  }
  return result;
}

export async function fetchRustLibraryAccess() {
  const response = await fetch('/api/auth/me');
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(errorTextFromBody(response.status, await response.text()));
  const user: CurrentUser = await response.json();
  return { canWrite: user.admin === true || user.templateLibrary === true };
}
export async function moveRustTemplates(templates: number[], group: string | null) {
  if (!templates.length || templates.length > MOVE_TEMPLATES_MAX)
    throw new Error('Выберите от 1 до ' + MOVE_TEMPLATES_MAX + ' шаблонов');
  // Только явный null означает снятие группы.
  if (group !== null) {
    const error = groupError(group);
    if (error) throw new Error(error);
  }
  const body: MoveTemplates = group === null ? { templates } : { templates, group };
  await request(library + '/group', 'POST', body);
}
export const fetchRustTemplate = (id: number) => revision(`${library}/${id}`);
export const fetchRustTemplateVersion = (id: number, version: number) =>
  revision(`${library}/${id}/versions/${version}`);
export const fetchRustTemplateAt = (id: number, time: string) =>
  revision(`${library}/${id}/at?${new URLSearchParams({ time })}`);
export function fetchRustTemplateVersions(id: number, beforeVersion?: number) {
  const query = new URLSearchParams({ limit: '30' });
  if (beforeVersion !== undefined) query.set('beforeVersion', String(beforeVersion));
  return json<VersionList>(`${library}/${id}/versions?${query}`);
}
export async function createRustTemplate(document: unknown, group?: string) {
  validateRustDocument(document);
  if (group !== undefined) {
    const error = groupError(group);
    if (error) throw new Error(error);
  }
  const query = group === undefined ? '' : '?' + new URLSearchParams({ group });
  const response = await request(library + query, 'POST', document);
  const id = Number(response.headers.get('Location')?.split('/').at(-1));
  if (!Number.isSafeInteger(id) || id < 1)
    throw new Error('Шаблон создан. Обновите список шаблонов.');
  return id;
}
export async function saveRustTemplate(id: number, document: unknown, basedOnVersion: number) {
  validateRustDocument(document);
  return revision(`${library}/${id}`, 'PUT', { document, basedOnVersion, saveKind: 'manual' });
}
export const restoreRustTemplate = (id: number, version: number) =>
  revision(`${library}/${id}/versions/${version}/restore`, 'POST');
export const deleteRustTemplate = (id: number, basedOnVersion: number) =>
  request(`${library}/${id}?basedOnVersion=${basedOnVersion}`, 'DELETE');
export async function upgradeRustTemplate(
  id: number,
  template: number,
  body: UpgradeRequest,
): Promise<UpgradeReport> {
  // До 1.19 шлюз не передавал поле skipped.
  const report = await json<Partial<UpgradeReport>>(
    `${project(id)}/templates/${template}/upgrade`,
    'POST',
    body,
  );
  const { scenes, droppedArgs, skipped = [] } = report ?? {};
  if (
    !Array.isArray(scenes) ||
    !Array.isArray(droppedArgs) ||
    !Array.isArray(skipped) ||
    skipped.some(
      (scene: SkippedScene) =>
        !Number.isSafeInteger(scene?.id) ||
        typeof scene.name !== 'string' ||
        !Array.isArray(scene.errors) ||
        scene.errors.some(
          (error) => typeof error?.field !== 'string' || typeof error.message !== 'string',
        ),
    )
  )
    throw new Error(
      'Шлюз вернул некорректный отчёт. Проверьте версии схем перед повторным обновлением.',
    );
  return { scenes, droppedArgs, skipped };
}
export const autobindRustProject = (id: number, channelRoot: string) =>
  json<AutobindReport>(`${project(id)}/autobind`, 'POST', { channelRoot });
