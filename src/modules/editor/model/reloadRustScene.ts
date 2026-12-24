import { toast } from 'sonner';
import { dropScene, fetchSceneWithVersion } from '@/core/project';
import { documentGone } from '@/shared/api/editorWatch';
import { editorStore } from './editorStoreRef';
import { editorSession } from './editorSession';
import { applyLoadedScene } from './editorStoreInternals';

export async function reloadRustScene(id: number) {
  const store = editorStore();
  const { scene, currentProject, sceneSource, versionPreview, isSaving, elements } =
    store.getState();
  if (
    !scene ||
    scene.id !== id ||
    scene.backend !== 'rust' ||
    !currentProject ||
    scene.project_id !== currentProject.id ||
    sceneSource !== 'draft' ||
    versionPreview ||
    isSaving ||
    documentGone('scene', id)
  )
    return false;
  const seq = editorSession.sceneLoadSeq;
  const generation = editorSession.documentGeneration;
  try {
    dropScene(currentProject.id, id);
    const latest = await fetchSceneWithVersion(currentProject.id, id, { fresh: true });
    const state = store.getState();
    if (
      seq !== editorSession.sceneLoadSeq ||
      generation !== editorSession.documentGeneration ||
      state.scene !== scene ||
      state.currentProject?.id !== currentProject.id ||
      state.versionPreview ||
      state.sceneSource !== 'draft' ||
      state.isSaving ||
      state.elements !== elements ||
      documentGone('scene', id)
    )
      return false;
    if (!applyLoadedScene(latest.scene, latest.version ?? null, latest.elements)) return false;
    store.temporal.getState().clear();
    return true;
  } catch {
    toast.error('Не удалось перечитать схему. Локальные правки сохранены в редакторе.');
    return false;
  }
}
