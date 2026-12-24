import { documentGone } from '@/shared/api/editorWatch';
import { grantOf, useSessionUserStore } from '@/core/access';
import { editorStore } from './editorStoreRef';
export function canEditRustDraft() {
  const { currentProject, scene, sceneSource, versionPreview, projectList } =
    editorStore().getState();
  if (
    !currentProject ||
    scene?.backend !== 'rust' ||
    !scene.rustDocument ||
    documentGone('scene', scene.id) ||
    scene.project_id !== currentProject.id ||
    sceneSource !== 'draft' ||
    versionPreview
  )
    return false;
  const project = projectList.find(({ id }) => id === currentProject.id) ?? currentProject;
  return grantOf(project, useSessionUserStore.getState().admin).edit;
}
