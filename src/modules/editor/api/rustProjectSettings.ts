import { validateRustDocument } from '../lib/validateRustDocument';
import { readRustSaveConflict, SaveConflictError } from '@/core/project';
import { errorTextFromBody } from '@/core/access';
import { MODEL_FORMAT_VERSION } from '@/shared/contracts/rust/constants';
import type { ProjectDocument } from '@/shared/contracts/rust/ProjectDocument';
import type { VersionContent } from '@/shared/contracts/rust/VersionContent';
import type { SaveRequest } from '@/shared/contracts/rust/SaveRequest';

async function settingsRequest(
  projectId: number,
  body?: SaveRequest<ProjectDocument>,
): Promise<VersionContent<ProjectDocument>> {
  if (body) validateRustDocument(body.document);
  const response = await fetch(
    `/api/editor/projects/${projectId}/settings`,
    body && {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  if (response.status === 409) {
    const conflict = readRustSaveConflict(await response.json().catch(() => null));
    if (conflict) throw new SaveConflictError(conflict);
    throw new Error(
      'Настройки изменились на сервере. Скопируйте свои правки и откройте актуальную версию настроек.',
    );
  }
  if (!response.ok) throw new Error(errorTextFromBody(response.status, await response.text()));
  const result = (await response.json()) as Partial<VersionContent<ProjectDocument>> | null;
  if (
    !result?.version ||
    !Number.isSafeInteger(result.version.versionNo) ||
    result.version.versionNo < 1 ||
    result.document?.v !== MODEL_FORMAT_VERSION ||
    !Array.isArray(result.document.internalTags)
  ) {
    throw new Error('Некорректный документ настроек Rust или номер его версии');
  }
  return { document: result.document, version: result.version };
}

export const loadRustSettings = (projectId: number) => settingsRequest(projectId);
export const saveRustSettings = (
  projectId: number,
  document: ProjectDocument,
  basedOnVersion: number,
) => settingsRequest(projectId, { document, basedOnVersion, saveKind: 'manual' });
