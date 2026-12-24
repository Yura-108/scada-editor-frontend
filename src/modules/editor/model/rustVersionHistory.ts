import { documentGone } from '@/shared/api/editorWatch';
import { toast } from 'sonner';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { withSaveLock } from './saveFlow';
import { grantOf, useSessionUserStore } from '@/core/access';
import type { VersionPreview } from '@/core/project';
import {
  dropScene,
  fetchRustSceneAt,
  restoreRustSceneVersion,
  fetchRustSceneVersion,
  fetchRustSceneVersions,
  type VersionListQuery,
} from '@/core/project';
import { editorSession } from './editorSession';
import { editorStore } from './editorStoreRef';
import {
  applyLoadedScene,
  discardVersionPreview,
  markSceneSaved,
  enterRenderedVersionPreview,
  getErrorMessage,
  VERSIONS_PAGE_SIZE,
} from './editorStoreInternals';

function rustHistoryTarget() {
  const { scene, currentProject, sceneSource } = editorStore().getState();
  if (
    scene?.backend !== 'rust' ||
    !currentProject ||
    scene.project_id !== currentProject.id ||
    sceneSource !== 'draft'
  ) {
    return null;
  }

  const projectId = currentProject.id;
  const sceneLoadSeq = editorSession.sceneLoadSeq;
  return {
    projectId,
    sceneId: scene.id,
    isCurrent: () => {
      const current = editorStore().getState();
      return (
        editorSession.sceneLoadSeq === sceneLoadSeq &&
        current.scene === scene &&
        current.currentProject?.id === projectId &&
        current.sceneSource === 'draft'
      );
    },
  };
}

let listRequest = 0;

export async function loadRustVersionHistory(opts?: VersionListQuery & { append?: boolean }) {
  const target = rustHistoryTarget();
  if (!target) return;
  const store = editorStore();
  const state = store.getState();
  const beforeVersion = opts?.append ? state.rustVersionCursor : null;
  if (opts?.append && (beforeVersion === null || state.isVersionsLoading)) return;

  const request = ++listRequest;
  const isCurrent = () => request === listRequest && target.isCurrent();
  const kinds = opts?.kinds ?? state.versionsKinds ?? undefined;
  store.setState({
    isVersionsLoading: true,
    ...(opts?.kinds ? { versionsKinds: opts.kinds } : {}),
  });
  try {
    const { versions, nextBeforeVersion } = await fetchRustSceneVersions(
      target.projectId,
      target.sceneId,
      {
        kinds,
        limit: opts?.limit ?? VERSIONS_PAGE_SIZE,
        beforeVersion: beforeVersion ?? undefined,
      },
    );
    if (!isCurrent()) return;
    store.setState((current) => ({
      versions: opts?.append ? [...current.versions, ...versions] : versions,
      rustVersionCursor: nextBeforeVersion,
      versionsExhausted: nextBeforeVersion === null,
    }));
  } catch (error) {
    if (isCurrent()) toast.error(getErrorMessage(error, 'Не удалось загрузить историю версий'));
  } finally {
    if (isCurrent()) store.setState({ isVersionsLoading: false });
  }
}

export function previewRustVersion(versionNo: number) {
  return previewRustHistory({ versionNo });
}

export function previewRustVersionAt(atTime: string) {
  return previewRustHistory({ atTime });
}

async function previewRustHistory(selection: { versionNo: number } | { atTime: string }) {
  const target = rustHistoryTarget();
  if (!target || editorStore().getState().isSaving) return;
  const request = ++editorSession.rustVersionPreviewSeq;
  const isCurrent = () => request === editorSession.rustVersionPreviewSeq && target.isCurrent();

  try {
    const { projectId, sceneId } = target;
    const { elements, summary } = await ('atTime' in selection
      ? fetchRustSceneAt(projectId, sceneId, selection.atTime)
      : fetchRustSceneVersion(projectId, sceneId, selection.versionNo));
    if (!isCurrent() || editorStore().getState().isSaving) return;
    const preview: VersionPreview = {
      versionNo: summary.version_no,
      kind: summary.kind,
      userName: summary.user_name,
      createdAt: summary.created_at,
      ...('atTime' in selection && { atTime: selection.atTime }),
    };
    enterRenderedVersionPreview(elements, preview);
  } catch (error) {
    if (isCurrent()) toast.error(getErrorMessage(error, 'Не удалось открыть версию'));
  }
}

export async function restoreRustVersion(versionNo: number) {
  const target = rustHistoryTarget();
  const store = editorStore();
  const canRestore = () => {
    if (target && documentGone('scene', target.sceneId)) return false;
    const { currentProject, projectList } = store.getState();
    const project = projectList.find(({ id }) => id === currentProject?.id) ?? currentProject;
    return grantOf(project, useSessionUserStore.getState().admin).edit;
  };
  if (!target || !canRestore() || store.getState().isSaving) return false;
  const confirmed = await confirmModal({
    title: `Восстановить версию ${versionNo}?`,
    description:
      'Содержимое выбранной версии станет новым черновиком. Несохранённые изменения будут потеряны.',
    confirmLabel: 'Восстановить',
  });
  if (!confirmed) return false;
  return withSaveLock(async () => {
    if (!target.isCurrent() || !canRestore()) return false;
    const { projectId, sceneId } = target;
    editorSession.rustVersionPreviewSeq++;
    store.setState({ isSaving: true });
    dropScene(projectId, sceneId);
    try {
      const restored = await restoreRustSceneVersion(projectId, sceneId, versionNo);
      dropScene(projectId, sceneId);
      if (!target.isCurrent()) return true;
      discardVersionPreview();
      const temporal = store.temporal.getState();
      temporal.pause();
      try {
        applyLoadedScene(restored.scene, restored.version ?? null, restored.elements);
        const { scene } = store.getState();
        if (scene)
          store.setState((state) => ({
            sceneList: state.sceneList.map((item) =>
              item.id === sceneId ? { ...item, name: scene.name, versionNo: scene.version } : item,
            ),
          }));
        temporal.clear();
        markSceneSaved(true);
      } finally {
        store.temporal.getState().resume();
      }
      void loadRustVersionHistory();
      toast.success(`Версия ${versionNo} восстановлена как версия ${restored.version}`);
      return true;
    } catch (error) {
      dropScene(projectId, sceneId);
      if (target.isCurrent()) toast.error(getErrorMessage(error, 'Не удалось восстановить версию'));
      return false;
    } finally {
      store.setState({ isSaving: false });
    }
  });
}
