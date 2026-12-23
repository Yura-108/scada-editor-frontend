import { toast } from 'sonner';
import isEqual from 'lodash/isEqual';
import { replaceRustDrawing } from '@/core/scene';
import { editProperty, type PropertyEdit } from '../lib/rustProperties';
import { editorStore } from './editorStoreRef';
import { canEditRustDraft } from './rustEditAccess';

export function editRustProperty(id: string, edit: PropertyEdit) {
  const store = editorStore();
  const { elements, selectedIds, isSaving } = store.getState();
  if (!canEditRustDraft() || isSaving || selectedIds.length !== 1 || selectedIds[0] !== id)
    return false;
  const ref = elements.find((e) => e.key === id)?.rustShape;
  if (!ref) return false;
  const parent = elements.find((e) => e.rustDrawing?.key === ref.component);
  if (!parent?.rustDrawing) return false;
  try {
    const next = editProperty(parent.rustDrawing, ref.shape, edit);
    if (!isEqual(next, parent.rustDrawing))
      store.setState({ elements: replaceRustDrawing(elements, parent.key, next) });
    return true;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Не удалось изменить свойства.');
    return false;
  }
}
