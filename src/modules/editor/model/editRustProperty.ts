import type { Component } from '@/shared/contracts/rust/Component';
import { changeComponentTag, type TagEdit } from '../lib/rustComponentTags';
import { validateAppearance } from '../lib/rustAppearance';
import { activeFrame, editFrameDrawing } from '../lib/rustFrames';
import { toast } from 'sonner';
import isEqual from 'lodash/isEqual';
import { replaceRustDrawing } from '@/core/scene';
import { editProperty, type PropertyEdit } from '../lib/rustProperties';
import { editorStore } from './editorStoreRef';
import { canEditRustDraft } from './rustEditAccess';

export function editComponentTag(id: string, expected: Component, edit: TagEdit) {
  editComponent(id, expected, (current) => changeComponentTag(current, edit));
}
export function editComponent(
  id: string,
  expected: Component,
  change: (current: Component) => Component,
) {
  const store = editorStore();
  const { elements, isSaving } = store.getState();
  const current = elements.find((e) => e.key === id)?.rustDrawing;
  if (!canEditRustDraft() || isSaving || !current || !isEqual(current, expected))
    throw Error('Компонент изменился или редактирование недоступно. Откройте форму заново.');
  const next = change(current);
  if (!isEqual(next, current)) store.setState({ elements: replaceRustDrawing(elements, id, next) });
}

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
    const c = parent.rustDrawing;
    const frame = activeFrame(c, parent.key, store.getState().rustFrames);
    const next =
      'on' in edit
        ? editProperty(c, ref.shape, edit)
        : editFrameDrawing(c, frame?.key, (visual) => editProperty(visual, ref.shape, edit));
    if ('style' in edit) validateAppearance(next, ref.shape);
    if (!isEqual(next, parent.rustDrawing))
      store.setState({ elements: replaceRustDrawing(elements, parent.key, next) });
    return true;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Не удалось изменить свойства.');
    return false;
  }
}
