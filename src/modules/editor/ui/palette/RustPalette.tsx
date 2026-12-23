import { RustNodePalette } from './RustNodePalette';
import { useCurrentProjectGrant } from '@/core/access';
import { EmptyState } from '@/shared/ui/EmptyState';
import { rustPalette } from '../../lib/rustPalette';
import { useEditorStore } from '../../model/editorStore';
import { PaletteList } from './Palette';

export function RustPalette() {
  const scene = useEditorStore((s) => s.scene);
  const draft = useEditorStore((s) => s.sceneSource === 'draft' && !s.versionPreview);
  const saving = useEditorStore((s) => s.isSaving);
  const edit = useCurrentProjectGrant().edit;
  if (!scene?.rustDocument)
    return <EmptyState size="sm" title="Откройте схему для добавления фигур" className="p-4" />;
  if (!draft || !edit)
    return <EmptyState size="sm" title="Схема открыта только для просмотра" className="p-4" />;
  return (
    <fieldset disabled={saving} className="flex h-full min-w-0 flex-col">
      <legend className="sr-only">Фигуры схемы</legend>
      <RustNodePalette />
      <div className="min-h-0 flex-1">
        <PaletteList paletteItems={rustPalette} rust />
      </div>
    </fieldset>
  );
}
