import {
  RustValidationError,
  fieldIssues,
  sceneIssues,
  validationIssues,
} from '../lib/rustValidation';
import { validateRustDocument } from '../lib/validateRustDocument';
import type { MergeReport } from '@/shared/contracts/rust/MergeReport';
import {
  isRustMergeAddress,
  readRustSaveConflict,
  readRustScene,
  type CachedScene,
  type SaveConflict,
} from '@/core/project';
import { errorTextFromBody } from '@/core/access';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { SaveRequest } from '@/shared/contracts/rust/SaveRequest';

export async function requestSaveRustScene(
  sceneId: number,
  projectId: number,
  body: SaveRequest<SceneDocument>,
): Promise<{ conflict: SaveConflict } | { entry: CachedScene; merged: boolean }> {
  validateRustDocument(body.document);
  const response = await fetch(`/api/editor/scene/${sceneId}?project_id=${projectId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    // Не-JSON ошибки остаются доступны через общий разбор текста.
  }
  if (response.status === 409) {
    const conflict = readRustSaveConflict(payload);
    if (conflict) return { conflict };
  }
  const issues = validationIssues(response.status, payload);
  if (issues.length) throw new RustValidationError(issues);
  if (!response.ok) throw new Error(errorTextFromBody(response.status, text));

  try {
    const entry = await readRustScene(payload, projectId, sceneId);
    const warnings = fieldIssues((payload as { warnings?: unknown }).warnings);
    if (warnings.length && entry.scene.rustDocument)
      entry.scene.rustValidation = {
        warning: true,
        issues: sceneIssues(entry.scene.rustDocument, warnings),
      };
    const { merge } = payload as { merge?: MergeReport };
    if (
      merge &&
      Number.isSafeInteger(merge.baseVersion) &&
      Number.isSafeInteger(merge.mergedWithVersion) &&
      Array.isArray(merge.changes)
    ) {
      entry.scene.rustMerge = {
        ...merge,
        changes: merge.changes.filter(
          (c) =>
            c &&
            typeof c.label === 'string' &&
            isRustMergeAddress(c, c.change === 'reorder_dropped') &&
            (c.author === undefined || typeof c.author === 'string') &&
            ['added', 'modified', 'deleted', 'reorder_dropped'].includes(c.change),
        ),
      };
    }
    return { entry, merged: Boolean(merge) };
  } catch (error) {
    throw new Error(
      'Шлюз подтвердил сохранение, но результат не удалось открыть. Откройте свежую версию схемы.',
      { cause: error },
    );
  }
}
