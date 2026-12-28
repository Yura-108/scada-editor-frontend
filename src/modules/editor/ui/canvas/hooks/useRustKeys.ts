import { leaveRustGroup } from '../../../model/rustGroup';
import { useEffect } from 'react';
import { isModalOpen } from '@/shared/ui/dialog/modalStore';
import { previewElements } from '../../../model/rustFramePreview';
import { useEditorStore } from '../../../model/editorStore';
import { canEditRustDraft } from '../../../model/rustEditAccess';
import { runRustAction, type RustAction } from '../../../model/rustCanvas';
import { canvasLayout, selectionBox } from '../../../lib/rustCanvasLayout';

export function useRustKeys(enabled: boolean, dragging: boolean) {
  useEffect(() => {
    if (!enabled) return;
    function keydown(e: KeyboardEvent) {
      if (e.defaultPrevented || !canEditRustDraft() || isModalOpen() || e.altKey) return;
      const state = useEditorStore.getState();
      if (state.isSaving || state.pendingPlacement) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el?.closest('[role="dialog"],[role="alertdialog"],[role="listbox"],[role="menu"]'))
        return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.code === 'KeyS') {
        e.preventDefault();
        if (el instanceof HTMLInputElement) el.blur();
        queueMicrotask(() => {
          const s = useEditorStore.getState();
          if (s.scene === state.scene && s.isDirty && !s.isSaving) void s.exportScene();
        });
        return;
      }
      if (el?.isContentEditable || el?.closest('input,textarea,select,[role="combobox"]')) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (dragging || e.repeat) return;
        if (state.activeGroupKey) leaveRustGroup();
        else state.clearSelection();
        return;
      }
      const keys: Record<string, RustAction> = ctrl
        ? {
            KeyC: 'copy',
            KeyV: 'paste',
            KeyD: 'duplicate',
            KeyG: e.shiftKey ? 'ungroup' : 'group',
            KeyZ: e.shiftKey ? 'redo' : 'undo',
            KeyY: 'redo',
          }
        : { Delete: 'delete', Backspace: 'delete' };
      if (ctrl && e.code === 'KeyA') {
        e.preventDefault();
        const items = canvasLayout(previewElements(state), state.activeGroupKey);
        const parent =
          items.find((b) => state.selectedIds.includes(b.key))?.parent ??
          state.activeGroupKey ??
          state.elements.find((e) => e.rustDrawing)?.key;
        state.selectMultiple(items.filter((b) => !b.node && b.parent === parent).map((b) => b.key));
        return;
      }
      if (
        !ctrl &&
        e.shiftKey &&
        !dragging &&
        (e.code === 'KeyH' || e.code === 'KeyV') &&
        state.elements.some((el) => el.rustShape && el.key === state.selectedIds[0])
      ) {
        e.preventDefault();
        if (!e.repeat) runRustAction(e.code === 'KeyH' ? 'flipX' : 'flipY');
        return;
      }
      if (keys[e.code]) {
        e.preventDefault();
        if (!e.repeat && (ctrl || state.selectedIds.length)) runRustAction(keys[e.code]);
        return;
      }
      if (ctrl || !e.code.startsWith('Arrow') || !state.selectedIds.length) return;
      const selected = canvasLayout(previewElements(state), state.activeGroupKey).filter((b) =>
        state.selectedIds.includes(b.key),
      );
      if (!selected.length) return;
      e.preventDefault();
      const b =
        selected.length === 1
          ? { x: selected[0].localX, y: selected[0].localY }
          : selectionBox(selected);
      const step = e.shiftKey ? 20 : 1;
      runRustAction({
        x: b.x + (e.code === 'ArrowRight' ? step : e.code === 'ArrowLeft' ? -step : 0),
        y: b.y + (e.code === 'ArrowDown' ? step : e.code === 'ArrowUp' ? -step : 0),
      });
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [enabled, dragging]);
}
