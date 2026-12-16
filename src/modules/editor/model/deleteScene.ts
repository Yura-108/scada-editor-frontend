import { toast } from 'sonner';
import { dropScene, fetchCurrentVersion } from '@/core/project';
import type { EditorState } from './editorStore';
import { deleteRustDocument } from '../api/projects';
import { emptyDocument, noVersions } from './scenePatches';
import { editorStore } from './editorStoreRef';
import {
  canManageScenes,
  refuseViewOnly,
  deleteComponentsRequest,
  discardVersionPreview,
  getErrorMessage,
} from './editorStoreInternals';

export async function deleteScene(
  set: (state: (current: EditorState) => Partial<EditorState>) => void,
  get: () => EditorState,
  id: number,
) {
  try {
    const { currentProject } = get();
    if (!currentProject) {
      toast.error('Сначала выберите проект');
      return false;
    }
    if (!canManageScenes()) {
      refuseViewOnly();
      return false;
    }

    const wasCurrent = get().scene?.id === id;

    if (get().rustProjects) {
      const version = wasCurrent
        ? get().sceneVersion
        : get().sceneList.find((item) => item.id === id)?.versionNo;
      await deleteRustDocument('scene', id, version);
    } else {
      const basedOnVersion = wasCurrent
        ? get().sceneVersion
        : await fetchCurrentVersion('scenes', id).catch(() => null);

      await deleteComponentsRequest([id], basedOnVersion);
    }
    dropScene(currentProject.id, id);
    if (get().currentProject?.id !== currentProject.id || get().sceneSource !== 'draft')
      return false;
    const removingOpen = get().scene?.id === id;

    set((state) => ({
      sceneList: state.sceneList.filter((s) => s.id !== id),
      ...(state.scene?.id === id
        ? // Версии удалённой сцены больше ни к чему не относятся.
          { ...emptyDocument(), ...noVersions() }
        : {}),
    }));

    // Удалили сцену, которую как раз просматривали в истории: холст остался бы
    // readOnly без единого способа выйти — сцены-то больше нет.
    if (removingOpen) {
      discardVersionPreview();
      editorStore().temporal.getState().clear();
    }

    toast.success('Схема удалена');
    return true;
  } catch (err: unknown) {
    console.error(err);
    toast.error(getErrorMessage(err, 'Ошибка удаления схемы'));
    return false;
  }
}
