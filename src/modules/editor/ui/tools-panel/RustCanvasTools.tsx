import { RustSceneFiles } from './RustSceneFiles';
import { useStore } from 'zustand';
import {
  Copy,
  ClipboardPaste,
  Group,
  Ungroup,
  Undo2,
  Redo2,
  Trash2,
  FlipHorizontal2,
  FlipVertical2,
  RotateCw,
  CopyPlus,
} from 'lucide-react';
import { useCurrentProjectGrant } from '@/core/access';
import { useEditorStore } from '../../model/editorStore';
import { runRustAction } from '../../model/rustCanvas';
import { TooltipBtn, ToolbarDivider } from './TooltipBtn';

export function RustCanvasTools() {
  const canEdit = useCurrentProjectGrant().edit;
  const disabled = useEditorStore(
    (s) => s.isSaving || !!s.versionPreview || s.sceneSource !== 'draft',
  );
  const count = useEditorStore((s) => s.selectedIds.length);
  const selected = useEditorStore((s) =>
    s.elements.find(
      (e) => e.key === s.selectedIds[0] && (e.rustShape || e.rustInstance || e.rustDrawing),
    ),
  );
  const undo = useStore(useEditorStore.temporal, (s) => s.pastStates.length > 0);
  const redo = useStore(useEditorStore.temporal, (s) => s.futureStates.length > 0);
  if (!canEdit) return null;
  const tools = [
    [Undo2, 'Отменить (Ctrl+Z)', 'undo', !undo],
    [Redo2, 'Повторить (Ctrl+Y)', 'redo', !redo],
    [Copy, 'Копировать (Ctrl+C)', 'copy', !selected?.rustShape],
    [ClipboardPaste, 'Вставить (Ctrl+V)', 'paste', false],
    [CopyPlus, 'Дублировать (Ctrl+D)', 'duplicate', !selected],
    [Group, 'Сгруппировать (Ctrl+G)', 'group', count < 2],
    [
      Ungroup,
      'Разгруппировать (Ctrl+Shift+G)',
      'ungroup',
      count !== 1 || !selected?.rustShape || selected.type !== 'group',
    ],
    [
      RotateCw,
      'Повернуть на 90°',
      {
        rotation:
          ((selected?.rustRotation ??
            selected?.rustDrawing?.place.rotation ??
            selected?.rustInstance?.place.rotation ??
            0) +
            90) %
          360,
      },
      !selected || count !== 1,
    ],
    [FlipHorizontal2, 'Отразить по горизонтали (Shift + H)', 'flipX', !selected?.rustShape],
    [FlipVertical2, 'Отразить по вертикали (Shift + V)', 'flipY', !selected?.rustShape],
    [Trash2, 'Удалить (Delete)', 'delete', !selected],
  ] as const;
  return (
    <>
      <RustSceneFiles disabled={disabled} />
      <ToolbarDivider />
      {tools.map(([Icon, label, action, blocked]) => (
        <TooltipBtn
          key={label}
          label={label}
          icon={<Icon size={16} />}
          disabled={disabled || blocked}
          onClick={() => runRustAction(action)}
        />
      ))}
    </>
  );
}
