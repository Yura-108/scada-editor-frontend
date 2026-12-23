import { RustValidationError, validationIssues } from '../lib/rustValidation';
import { errorTextFromBody } from '@/core/access';
import { readRustScene } from '@/core/project';
import type { DiagramElement, SceneType } from '@/core/scene';
import type { SceneList } from '@/shared/contracts/rust/SceneList';
// переедут в core/scene вместе с остальным lib (шаг 8)
import { releaseVersionOf, type SceneSource } from '@/core/project';

export interface SceneListItem {
  id: number;
  name: string;
  versionNo?: number;
}

export type SceneListResult =
  | { kind: 'list'; list: SceneListItem[]; releaseVersion: number | null }
  /** 409 у выпуска: показ схем сейчас недоступен. */
  | { kind: 'releaseUnavailable' };

function rustDraftScenes(body: unknown): SceneListItem[] {
  const items = (body as Partial<SceneList> | null)?.items;
  if (!Array.isArray(items)) return [];

  return items.flatMap((scene) =>
    scene && Number.isSafeInteger(scene.id) && scene.id > 0 && typeof scene.name === 'string'
      ? [{ id: scene.id, name: scene.name, versionNo: scene.versionNo }]
      : [],
  );
}

/**
 * Список сцен проекта. Монитор (`release`) берёт схемы prod-выпуска, редактор (`draft`) —
 * черновика. У выпуска заодно приходит номер выпуска в `X-Release-Version`.
 */
export async function requestSceneList(
  projectId: number,
  source: SceneSource,
): Promise<SceneListResult> {
  const res = await fetch(
    source === 'release'
      ? `/api/runtime/projects/${projectId}/scenes`
      : `/api/editor/scene?project_id=${projectId}`,
  );

  if (source === 'release' && res.status === 409) {
    return { kind: 'releaseUnavailable' };
  }
  if (!res.ok) {
    throw new Error(await res.text().catch(() => 'Ошибка загрузки списка схем'));
  }

  const json = await res.json();
  return {
    kind: 'list',
    list: Array.isArray(json) ? json : source === 'draft' ? rustDraftScenes(json) : [],
    releaseVersion: source === 'release' ? releaseVersionOf(res) : null,
  };
}

/** Новая сцена в проекте. */
export async function requestCreateScene(
  name: string,
  projectId: number,
): Promise<{ scene: SceneType; elements: DiagramElement[] }> {
  const payload = { name, project_id: projectId };

  const res = await fetch('/api/editor/scene', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text();
    const issues = validationIssues(res.status, text);
    if (issues.length) throw new RustValidationError(issues);
    throw new Error(errorTextFromBody(res.status, text));
  }

  const id = res.headers.get('X-Rust-Scene-Id');
  if (id) return readRustScene(await res.json(), projectId, Number(id));
  return { scene: await res.json(), elements: [] };
}
