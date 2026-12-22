import { grantOf, useSessionUserStore } from '@/core/access';
import { useEditorStore } from './editorStore';
export function canEditRustSettings(id: number, currentOnly: boolean) {
  const state = useEditorStore.getState();
  const project =
    state.projectList.find((p) => p.id === id) ??
    (state.currentProject?.id === id ? state.currentProject : null);
  return (
    project &&
    (!currentOnly || state.currentProject?.id === id) &&
    !state.versionPreview &&
    state.sceneSource === 'draft' &&
    grantOf(project, useSessionUserStore.getState().admin).edit
  );
}
