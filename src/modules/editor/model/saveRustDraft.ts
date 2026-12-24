import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { SceneType } from '@/core/scene';
import type { CachedScene } from '@/core/project';
import { toast } from 'sonner';
import { SaveConflictError, dropScene, fetchSceneWithVersion } from '@/core/project';
import { canEditRustDraft } from './rustEditAccess';
import { runRustAction } from './rustCanvas';
export { canEditRustDraft } from './rustEditAccess';
import {
  applyRustPositionEdits,
  collectRustPositionEdits,
  RUST_MAX_COORDINATE,
} from '@/core/scene';
import type { SaveSlice } from './slices/save.slice';
import { editorSession } from './editorSession';
import { editorStore } from './editorStoreRef';
import { applyLoadedScene, getErrorMessage, markSceneSaved } from './editorStoreInternals';
import { withSaveLock } from './saveFlow';
import { RustValidationError, sceneIssues } from '../lib/rustValidation';
import { requestSaveRustScene } from '../api/saveRustScene';

import { previewElements } from './rustFramePreview';
export function setRustShapePosition(key: string, axis: 'x' | 'y', value: number) {
  if (!canEditRustDraft() || !Number.isFinite(value) || Math.abs(value) > RUST_MAX_COORDINATE)
    return;
  const store = editorStore();
  const { isSaving } = store.getState();
  const elements = previewElements(store.getState());
  if (isSaving || !elements.some((el) => el.key === key && el.rustShape && el[axis] !== value))
    return;
  runRustAction({ [axis]: value }, [key]);
}

export async function saveRustDraft(options?: Parameters<SaveSlice['exportScene']>[0]) {
  const store = editorStore();
  if (!canEditRustDraft() || (options?.silent && editorSession.saveInFlight)) return false;

  const seq = editorSession.sceneLoadSeq;
  return withSaveLock(async () => {
    if (editorSession.sceneLoadSeq !== seq) return false;
    const { scene, sceneVersion, elements, selectedIds, isDirty } = store.getState();
    const document = scene?.rustDocument;
    const promote =
      scene?.rustVersionKind === 'autosave' &&
      !options?.silent &&
      options?.kind !== 'AUTOSAVE' &&
      options?.basedOnVersion == null;
    const baseline = editorSession.savedElementsSnapshot;
    if (
      !canEditRustDraft() ||
      !scene ||
      !document ||
      sceneVersion == null ||
      !baseline ||
      (!isDirty && !promote)
    )
      return false;
    const projectId = scene.project_id!;
    const sceneId = scene.id;
    const generation = editorSession.documentGeneration;
    const isCurrent = () =>
      editorSession.sceneLoadSeq === seq &&
      editorSession.documentGeneration === generation &&
      store.getState().scene === scene;

    let submitted = document;
    store.setState({ isSaving: true });
    try {
      const edits = collectRustPositionEdits(document, baseline, elements);
      if (!edits.length && !promote) {
        if (isCurrent()) markSceneSaved(false);
        return true;
      }

      let base = document;
      let basedOnVersion = sceneVersion;
      if (options?.basedOnVersion != null && options.basedOnVersion !== sceneVersion) {
        dropScene(projectId, sceneId);
        const latest = await fetchSceneWithVersion(projectId, sceneId, { fresh: true });
        if (!isCurrent()) return false;
        const latestDocument = (latest.scene as unknown as typeof scene).rustDocument;
        if (latest.version !== options.basedOnVersion || !latestDocument) {
          throw new Error(
            'Версия схемы снова изменилась. Сохраните ещё раз, чтобы увидеть актуальный конфликт.',
          );
        }
        base = latestDocument;
        basedOnVersion = latest.version;
      }

      dropScene(projectId, sceneId);
      submitted = applyRustPositionEdits(base, edits);
      const result = await requestSaveRustScene(sceneId, projectId, {
        document: submitted,
        basedOnVersion,
        saveKind: options?.kind === 'AUTOSAVE' ? 'autosave' : 'manual',
      });
      if ('conflict' in result) {
        if (isCurrent())
          store.setState(
            options?.silent
              ? { staleBaseVersion: result.conflict.current_version ?? null }
              : {
                  saveConflict: edits.length
                    ? result.conflict
                    : { ...result.conflict, incomplete: true },
                },
          );
        return false;
      }
      dropScene(projectId, sceneId);
      if (!isCurrent()) return true;
      const { entry, merged } = result;

      adoptRustSave(entry, selectedIds, merged);
      if (!options?.silent) notifySaved(entry, merged);
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      if (error instanceof RustValidationError) {
        store.setState({
          scene: {
            ...scene,
            rustValidation: { warning: false, issues: sceneIssues(submitted, error.issues) },
          },
        });
      }
      const message = getErrorMessage(error, 'Не удалось сохранить схему');
      if (options?.silent) {
        if (message !== store.getState().autosaveError) toast.error(message);
        store.setState({ autosaveError: message });
      } else {
        toast.error(message);
      }
      return false;
    } finally {
      store.setState({ isSaving: false });
    }
  });
}

function notifySaved(entry: CachedScene, merged: boolean) {
  const scene = entry.scene as unknown as SceneType;
  if (scene.rustMerge?.changes.some((c) => c.change === 'reorder_dropped')) {
    toast.warning(
      'Схема сохранена в вашем порядке. Перестановка другого пользователя не применена.',
    );
  } else if (scene.rustVersionKind === 'autosave') {
    toast.warning('Сервер вернул автосохранение. Создание ручной версии не подтверждено.');
  } else toast.success(merged ? 'Схема сохранена с параллельными правками' : 'Схема сохранена');
}

function adoptRustSave(entry: CachedScene, selectedIds: string[], clearHistory: boolean) {
  const store = editorStore();
  const temporal = store.temporal.getState();
  temporal.pause();
  try {
    applyLoadedScene(entry.scene, entry.version ?? null, entry.elements);
    const keys = new Set(entry.elements?.map(({ key }) => key));
    const { scene, sceneList } = store.getState();
    store.setState({
      selectedIds: selectedIds.filter((key) => keys.has(key)),
      sceneList: sceneList.map((item) =>
        item.id === scene?.id ? { ...item, name: scene.name, versionNo: scene.version } : item,
      ),
    });
    if (clearHistory) temporal.clear();
    markSceneSaved(true);
  } finally {
    store.temporal.getState().resume();
  }
}

export async function saveRustSceneDocument(
  scene: SceneType,
  basedOnVersion: number,
  document: SceneDocument,
  reviewedVersion = basedOnVersion,
) {
  return withSaveLock(async () => {
    const store = editorStore();
    const seq = editorSession.sceneLoadSeq;
    const generation = editorSession.documentGeneration;
    const isCurrent = () =>
      store.getState().scene === scene &&
      editorSession.sceneLoadSeq === seq &&
      editorSession.documentGeneration === generation;
    const state = store.getState();
    if (
      !canEditRustDraft() ||
      !scene.project_id ||
      !isCurrent() ||
      state.sceneVersion !== basedOnVersion ||
      state.isDirty
    ) {
      throw new Error(
        'Открытая схема изменилась. Скопируйте свои правки и откройте актуальный документ.',
      );
    }
    store.setState({ isSaving: true });
    const projectId = scene.project_id;
    try {
      const result = await requestSaveRustScene(scene.id, projectId, {
        document,
        basedOnVersion: reviewedVersion,
        saveKind: 'manual',
      });
      if ('conflict' in result) {
        throw new SaveConflictError(result.conflict);
      }
      dropScene(projectId, scene.id);
      if (isCurrent()) adoptRustSave(result.entry, state.selectedIds, true);
      notifySaved(result.entry, result.merged);
      return true;
    } finally {
      store.setState({ isSaving: false });
    }
  });
}
