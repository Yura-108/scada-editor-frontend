import { editorStore } from './editorStoreRef';
import { canEditRustDraft } from './rustEditAccess';

export function enterRustGroup(key: string) {
  const state = editorStore().getState();
  if (!canEditRustDraft() || state.isSaving || state.pendingPlacement) return;
  const group = state.elements.find((e) => e.key === key);
  const level = state.activeGroupKey ?? state.elements.find((e) => e.rustDrawing)?.key;
  if (
    group?.type === 'group' &&
    group.parentKey === level &&
    (group.rustDrawing || (group.rustShape && group.children.length))
  )
    state.enterGroup(key);
}
export function leaveRustGroup() {
  const store = editorStore();
  const state = store.getState();
  if (!state.activeGroupKey || !canEditRustDraft() || state.isSaving || state.pendingPlacement)
    return;
  const group = state.elements.find((e) => e.key === state.activeGroupKey);
  if (!group?.rustShape && !group?.rustDrawing) {
    state.exitGroup();
    return;
  }
  // Выделение покинутого контейнера возвращает нас на один уровень выше.
  state.select(group.key);
}
