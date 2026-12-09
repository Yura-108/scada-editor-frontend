import { fetchCurrentVersion, fetchSceneWithVersion } from '@/core/project';
import { applyLoadedScene } from './editorStoreInternals';
import { editorSession } from './editorSession';
import { editorStore } from './editorStoreRef';

/**
 * Проверка свежести схемы, показанной из кэша.
 *
 * Номер версии совпал — показано актуальное, ничего не делаем (обычный случай: один
 * лёгкий запрос вместо сборки всего дерева). Не совпал — перечитываем схему и тихо
 * подменяем, но только если пользователь её ещё не тронул. Если тронул — не подменяем:
 * `sceneVersion` остаётся номером показанного документа, и сохранение пойдёт обычным
 * путём конфликта (ручное — диалог слияния, автосохранение — баннер). Своей логики
 * слияния здесь нет и быть не должно.
 */
export const revalidateCachedScene = async (
  projectId: number,
  sceneId: number,
  shownVersion: number | null,
  generation: number,
  isRust: boolean,
): Promise<void> => {
  const seq = editorSession.sceneLoadSeq;
  try {
    if (!isRust && (await fetchCurrentVersion('scenes', sceneId)) === shownVersion) return;

    const { scene, version, elements } = await fetchSceneWithVersion(projectId, sceneId, {
      fresh: true,
    });
    if (isRust && version === shownVersion) return;
    const s = editorStore().getState();
    if (
      editorSession.sceneLoadSeq !== seq ||
      editorSession.documentGeneration !== generation ||
      s.scene?.id !== sceneId ||
      s.currentProject?.id !== projectId ||
      s.isDirty ||
      s.versionPreview
    )
      return;

    applyLoadedScene(scene, version ?? null, elements);
    if (version === undefined) void s.refreshSceneVersion();
    // Шагов undo у нетронутой схемы нет, но подмена документа — граница истории.
    editorStore().temporal.getState().clear();
  } catch (err) {
    // Молча: показанная схема остаётся, а сохранение всё равно сверит версию.
    console.warn('[scene-cache] не удалось проверить свежесть схемы:', err);
  }
};
