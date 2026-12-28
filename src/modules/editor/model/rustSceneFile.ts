import { readRustScene } from '@/core/project';
import { applyRustPositionEdits, collectRustPositionEdits, type SceneType } from '@/core/scene';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import { checkFileSize } from '../lib/rustSceneFile';
import { editorSession } from './editorSession';
import { editorStore } from './editorStoreRef';
import { canEditRustDraft } from './rustEditAccess';
import { saveRustSceneDocument } from './saveRustDraft';

export function exportRustDocument() {
  const { scene, isSaving, elements, isDirty } = editorStore().getState();
  const doc = scene?.rustDocument;
  const baseline = editorSession.savedElementsSnapshot;
  if (!doc || isSaving || !canEditRustDraft())
    throw Error('Откройте редактируемый черновик схемы.');
  if (!isDirty) return doc;
  if (!baseline) throw Error('Дождитесь загрузки схемы.');
  return applyRustPositionEdits(doc, collectRustPositionEdits(doc, baseline, elements));
}

export async function importRustDocument(scene: SceneType, version: number, source: SceneDocument) {
  const state = editorStore().getState();
  if (
    !canEditRustDraft() ||
    !scene.rustDocument ||
    !scene.project_id ||
    state.scene !== scene ||
    state.sceneVersion !== version ||
    state.isDirty ||
    state.isSaving ||
    state.pendingPlacement
  )
    throw Error('Схема изменилась. Завершите правки и повторите импорт.');
  // Ссылки на схему используют её имя. Номер версии берём только у целевой схемы.
  const document = { ...source, name: scene.rustDocument.name };
  checkFileSize(
    new Blob([JSON.stringify({ document, basedOnVersion: version, saveKind: 'manual' })]).size,
  );
  // Проверяем доступность закреплённых версий шаблонов до замены черновика.
  await readRustScene({ document, version: { versionNo: version } }, scene.project_id, scene.id);
  return saveRustSceneDocument(scene, version, document);
}
