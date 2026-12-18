import { useEffect } from 'react';
import { useRustPointer } from '../canvas/hooks/useRustPointer';
import { Canvas } from '../canvas';
import { PlacementHint } from '../canvas/PlacementHint';
import { useEditorStore } from '../../model/editorStore';
import { useSceneCameraMemory } from '../canvas/hooks/useSceneCameraMemory';

/**
 * Вкладка «Редактор» — обёртка холста.
 *
 * Отступ панели зума от правой боковой панели раньше приходил сюда числом
 * (`rightInset`) и менялся на каждый пиксель перетаскивания края. Теперь его
 * задаёт CSS-переменная `--ws-right-m` от WorkSpace, и проп не нужен.
 *
 * В режиме просмотра версии холст рисуется тем же кодом, но `readOnly` (как в
 * мониторе): слой уходит из hit-графа Konva, и старую версию нельзя случайно
 * подвинуть, приняв её за текущую сцену.
 */
export function EditorPanel() {
  const isVersionPreview = useEditorStore((s) => s.versionPreview !== null);
  const isRustDraft = useEditorStore((s) => s.scene?.backend === 'rust');
  const scene = useEditorStore((s) => s.scene);
  useEffect(
    () => () => {
      const state = useEditorStore.getState();
      if (
        state.pendingPlacement?.rustScene ||
        (state.pendingPlacement && state.scene?.backend === 'rust')
      )
        state.setPendingPlacement(null);
    },
    [scene, isVersionPreview],
  );
  const { handlers, overlay } = useRustPointer(isRustDraft && !isVersionPreview);
  // Каждая сцена помнит своё положение камеры (у монитора память своя).
  useSceneCameraMemory('editor');

  return (
    <div className="relative h-full w-full" {...handlers}>
      <Canvas readOnly={isVersionPreview || isRustDraft} archive={isRustDraft} />
      {overlay}
      {!isVersionPreview && <PlacementHint />}
    </div>
  );
}
