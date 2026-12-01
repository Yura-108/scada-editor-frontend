'use client';

import { Layers } from 'lucide-react';
import { DiagramElement } from '@/core/scene';
import { elementTypeLabel } from '../../lib/propertiesPanel';
import { useEditorStore } from '../../model/editorStore';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';

/** Заголовок панели и плашка режима «Править все состояния». */
export function PanelHeader({ element }: { element: DiagramElement }) {
  const editAllStates = useEditorStore((s) => s.editAllStates);
  const setEditAllStates = useEditorStore((s) => s.setEditAllStates);

  return (
    <>
      {/* Header */}
      <div className="shrink-0 p-4 pb-3 border-b border-border">
        {/* Единый вид заголовка панели (как в «Слоях»): раньше здесь был
            h3 text-base «Progress_bar Properties», в LayersPanel — h3 text-xs
            uppercase, а в RecipesPanel — h1 text-2xl. */}
        <h3
          className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          title={['Идентификатор элемента', element.key].join(': ')}
        >
          Свойства: {elementTypeLabel(element.type)}
        </h3>
      </div>

      {/* Режим правки всех состояний виден на ЛЮБОЙ вкладке: иначе про него забывают,
          и правка «только для Аварии» молча растекается по всем состояниям — ровно та
          ошибка, от которой режим и должен спасать. */}
      {editAllStates && (
        <Banner
          role="note"
          tone="warning"
          icon={Layers}
          className="shrink-0 mx-4 mt-3 items-center rounded-lg px-3 py-1.5 text-xs"
          actions={
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => setEditAllStates(false)}
            >
              Выключить
            </Button>
          }
        >
          Правка идёт во все состояния
        </Banner>
      )}
    </>
  );
}
