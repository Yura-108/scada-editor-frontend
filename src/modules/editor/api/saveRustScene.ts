import { validateRustDocument } from '../lib/validateRustDocument';
import type { MergeReport } from '@/shared/contracts/rust/MergeReport';
import {
  readSaveConflict,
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
    const conflict = readSaveConflict(payload);
    if (conflict) return { conflict };
  }
  if (!response.ok) throw new Error(errorTextFromBody(response.status, text));

  try {
    const entry = await readRustScene(payload, projectId, sceneId);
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
            (c.node === undefined || typeof c.node === 'string') &&
            Array.isArray(c.items) &&
            c.items.every(
              (step, index) =>
                step &&
                typeof step.list === 'string' &&
                step.list.length > 0 &&
                (step.key === undefined
                  ? index === c.items.length - 1
                  : typeof step.key === 'string' && step.key.length > 0),
            ) &&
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
