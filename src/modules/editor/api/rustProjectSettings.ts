import { rustProblemOf } from '@/shared/api/rustProblem';
import { validateRustDocument } from '../lib/validateRustDocument';
import { readRustSaveConflict, SaveConflictError } from '@/core/project';
import { errorTextFromBody } from '@/core/access';
import { MODEL_FORMAT_VERSION } from '@/shared/contracts/rust/constants';
import type { ProjectDocument } from '@/shared/contracts/rust/ProjectDocument';
import type { VersionContent } from '@/shared/contracts/rust/VersionContent';
import type { SaveRequest } from '@/shared/contracts/rust/SaveRequest';

export class AddressPrefixError extends Error {}

export async function loadProjectBranches(id: number): Promise<string[]> {
  const response = await fetch('/api/auth/admin/projects/' + id + '/branches', {
    cache: 'no-store',
  });
  if (response.status === 403)
    throw new Error('Для выбора ветки обратитесь к администратору проекта.');
  if (!response.ok) throw new Error('Не удалось загрузить ветки проекта.');
  const branches: unknown = await response.json();
  if (
    !Array.isArray(branches) ||
    !branches.every((b) => typeof b === 'string' && b.length > 0 && !/[{}]/.test(b))
  )
    throw new Error('Некорректный список веток проекта.');
  return branches;
}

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
  if (!response.ok) {
    const text = await response.text();
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      /* Ошибки шлюза могут быть текстовыми. */
    }
    const problem = rustProblemOf(payload);
    if (
      response.status === 400 &&
      problem?.code === 'validation_failed' &&
      Array.isArray(problem.errors)
    ) {
      const issue = problem.errors.find((item) => item?.field === 'document.addressPrefix');
      if (issue)
        throw new AddressPrefixError(
          typeof issue.message === 'string' && issue.message
            ? issue.message
            : 'Выберите ветку проекта.',
        );
    }
    if (
      response.status === 503 &&
      (problem?.reason === 'access_not_ready' || problem?.code === 'access_not_ready')
    )
      throw new Error('Права проекта ещё не загружены. Повторите попытку позже.');
    throw new Error(errorTextFromBody(response.status, text));
  }
  return readSettings(response);
}

export async function readSettings(response: Response) {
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
