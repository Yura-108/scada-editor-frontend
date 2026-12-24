import { useCurrentProjectGrant } from '@/core/access';
import { useDocumentNotice } from '@/shared/ui/DocumentNotice';
import { useEffect } from 'react';
import { useRustPointer } from '../canvas/hooks/useRustPointer';
import { RustViewContext } from '../canvas/rustView';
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
  const draft = useEditorStore((s) => s.sceneSource === 'draft');
  const saving = useEditorStore((s) => s.isSaving);
  const gone =
    useDocumentNotice('scene', isRustDraft && draft ? scene?.id : undefined, null)?.type === 'gone';
  const edit = useCurrentProjectGrant().edit;
  const rustView = isRustDraft
    ? draft && !isVersionPreview && edit && !saving && !gone
      ? 'edit'
      : 'preview'
    : undefined;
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
      <RustViewContext.Provider value={rustView}>
        <Canvas readOnly={isVersionPreview || isRustDraft} archive={isRustDraft} />
      </RustViewContext.Provider>
      {overlay}
      {!isVersionPreview && <PlacementHint />}
    </div>
  );
}
