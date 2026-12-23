'use client';

import { PaletteItemType } from '../../types/palette.types';
import { deletePaletteItem } from '../../model/palette';
import { useEditorStore } from '../../model/editorStore';
import { ElementType } from '@/core/scene';
import { Trash2 } from 'lucide-react';
import { IconButton } from '@/shared/ui/IconButton';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';

const STATIC_ID_THRESHOLD = 10 ** 5;

interface PaletteItemProps {
  item: PaletteItemType;
  rust?: boolean;
}

export default function PaletteItem({ item, rust }: PaletteItemProps) {
  const isStatic = item.id >= STATIC_ID_THRESHOLD;

  // «Вооружение» инструмента: клик по элементу палитры сохраняет его в pendingPlacement,
  // следующий клик по холсту ставит элемент (см. Canvas.handleStagePlacementClick).
  const armed = useEditorStore((s) => s.pendingPlacement?.id === item.id);

  const placement = () => ({
    rustParent: rust ? useEditorStore.getState().rustParent : undefined,
    rustScene: rust ? (useEditorStore.getState().scene ?? undefined) : undefined,
    id: item.id,
    type: item.type as ElementType,
    template: item.template,
    name: item.name,
  });
  const toggleArm = () => {
    const { pendingPlacement, setPendingPlacement } = useEditorStore.getState();
    setPendingPlacement(pendingPlacement?.id === item.id ? null : placement());
  };

  return (
    <div className="group relative flex items-center gap-1">
      {/* Настоящая кнопка, а не div: элемент палитры «вооружается» кликом, и это
          состояние (aria-pressed) должно быть слышно скринридеру, а сам элемент —
          достижим с клавиатуры. */}
      {/* Элемент можно и перетащить на холст (#10 п. 7): начало перетаскивания «вооружает»
          его, а бросок на холст ставит так же, как клик (usePendingPlacement). */}
      <button
        type="button"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', item.name);
          e.dataTransfer.effectAllowed = 'copy';
          useEditorStore.getState().setPendingPlacement(placement());
        }}
        onDragEnd={() => {
          if (rust) useEditorStore.getState().setPendingPlacement(null);
        }}
        onClick={toggleArm}
        aria-pressed={armed}
        title={
          armed
            ? `${item.name} — выбран, щёлкните по холсту`
            : `${item.name} — щёлкните, затем по холсту, или перетащите на холст`
        }
        className={`flex-1 min-w-0 text-left bg-muted hover:bg-muted-foreground/15
                 text-foreground px-3 py-2 rounded cursor-pointer
                 flex items-center transition-colors${
                   armed ? ' ring-2 ring-primary bg-primary/10' : ''
                 }`}
      >
        <span className="text-sm truncate">{item.name}</span>
      </button>

      {!isStatic && (
        <IconButton
          icon={Trash2}
          variant="danger"
          size="xs"
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={async () => {
            // Серверное удаление, undo его не откатит — спрашиваем подтверждение.
            const confirmed = await confirmModal({
              title: `Удалить шаблон «${item.name}»?`,
              description: 'Шаблон будет удалён из палитры безвозвратно.',
              confirmLabel: 'Удалить',
              danger: true,
            });
            if (confirmed) void deletePaletteItem(item.id);
          }}
          title="Удалить шаблон"
          label={`Удалить шаблон «${item.name}»`}
        />
      )}
    </div>
  );
}
