import { dropScene } from '@/core/project';
import { grantOf, useSessionUserStore } from '@/core/access';
import { editorStore } from './editorStoreRef';
import { hasUnsavedWork } from './editorStoreInternals';
import { withSaveLock } from './saveFlow';

export async function runRustProjectMutation<
  T extends { scenes: { id: number; versionNo: number; name: string }[] },
>(projectId: number, request: () => Promise<T>): Promise<T> {
  const store = editorStore();
  let result: T | undefined;
  await withSaveLock(async () => {
    const current = store.getState();
    const project =
      current.projectList.find((item) => item.id === projectId) ??
      (current.currentProject?.id === projectId ? current.currentProject : null);
    if (!grantOf(project, useSessionUserStore.getState().admin).edit)
      throw new Error('Для этой операции нужно право правки проекта');
    if (current.currentProject?.id === projectId && (hasUnsavedWork() || current.versionPreview)) {
      throw new Error(
        'Сохраните изменения схемы и выйдите из просмотра версии перед запуском операции',
      );
    }
    store.setState({ isSaving: true });
    try {
      result = await request();
      // При полном пропуске схем не меняем список, кэш и историю открытого черновика.
      if (!result.scenes.length) return true;
      const scenes = new Map(result.scenes.map((scene) => [scene.id, scene]));
      for (const { id } of scenes.values()) dropScene(projectId, id);
      const state = store.getState();
      if (state.currentProject?.id !== projectId || state.sceneSource !== 'draft') return true;
      store.setState({
        sceneList: state.sceneList.map((item) => {
          const changed = scenes.get(item.id);
          return changed ? { ...item, ...changed } : item;
        }),
      });
      if (state.scene && scenes.has(state.scene.id) && !hasUnsavedWork() && !state.versionPreview) {
        const sceneId = state.scene.id;
        await state.loadScene(sceneId, { keepHistory: true });
        if (
          store.getState().currentProject?.id === projectId &&
          store.getState().scene?.id === sceneId
        ) {
          store.temporal.getState().clear();
        }
      }
      return true;
    } finally {
      store.setState({ isSaving: false });
    }
  });
  return result!;
}
