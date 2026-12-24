import { createContext } from 'react';
import { monitorViewFromCamera, resolveMonitorView } from '@/core/scene';
import { useEditorStore } from '../../model/editorStore';
import { canEditRustDraft } from '../../model/rustEditAccess';

// В Rust слой Konva работает в readOnly и при редактировании: указатель обрабатывает useRustPointer.
export const RustViewContext = createContext<'edit' | 'preview' | undefined>(undefined);

export function toggleRustView(button: HTMLButtonElement) {
  const { camera, canvasRect, elements, isSaving, setMonitorView } = useEditorStore.getState();
  if (!canvasRect || isSaving || !canEditRustDraft()) return;
  if (resolveMonitorView(elements)) {
    setMonitorView(null);
    return;
  }
  // Панели лежат поверх Stage, область оператора начинается за левой панелью.
  const css = getComputedStyle(button);
  const inset = (side: string) => parseFloat(css.getPropertyValue('--ws-' + side + '-m')) || 0;
  const left = inset('left');
  const width = canvasRect.width - left - inset('right');
  if (width > 0 && canvasRect.height > 0)
    setMonitorView(
      monitorViewFromCamera(
        { ...camera, x: camera.x - left },
        { width, height: canvasRect.height },
      ),
    );
}
