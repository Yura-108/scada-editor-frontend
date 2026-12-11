import { toast } from 'sonner';
import {
  fetchRustSceneVersion,
  fetchRustSceneVersions,
  type VersionListQuery,
} from '@/core/project';
import { editorSession } from './editorSession';
import { editorStore } from './editorStoreRef';
import {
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

export async function previewRustVersion(versionNo: number) {
  const target = rustHistoryTarget();
  if (!target || editorStore().getState().isSaving) return;
  const request = ++editorSession.rustVersionPreviewSeq;
  const isCurrent = () => request === editorSession.rustVersionPreviewSeq && target.isCurrent();

  try {
    const { elements, summary } = await fetchRustSceneVersion(
      target.projectId,
      target.sceneId,
      versionNo,
    );
    if (!isCurrent() || editorStore().getState().isSaving) return;
    enterRenderedVersionPreview(elements, {
      versionNo: summary.version_no,
      kind: summary.kind,
      userName: summary.user_name,
      createdAt: summary.created_at,
    });
  } catch (error) {
    if (isCurrent()) toast.error(getErrorMessage(error, 'Не удалось открыть версию'));
  }
}
