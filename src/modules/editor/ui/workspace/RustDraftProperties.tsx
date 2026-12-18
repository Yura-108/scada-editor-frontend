'use client';

import { useMemo } from 'react';
import { useCurrentProjectGrant } from '@/core/access';
import { RUST_MAX_COORDINATE } from '@/core/scene';
import { Field, useFieldContext } from '@/shared/ui/field/Field';
import { NumberInput } from '@/shared/ui/field/NumberInput';
import { PickerSelect } from '@/shared/ui/field/PickerSelect';
import { useEditorStore } from '../../model/editorStore';
import { runRustAction } from '../../model/rustCanvas';
import type { Box } from '../../lib/rustGeometry';
const fields = { x: 'X', y: 'Y', w: 'Ширина', h: 'Высота', rotation: 'Поворот, °' } as const;
import { SaveButton } from '../tools-panel/SaveButton';

function CoordinateInput({
  shapeKey,
  axis,
  value,
}: {
  shapeKey: string;
  axis: keyof Box;
  value: number;
}) {
  const field = useFieldContext();
  return (
    <NumberInput
      id={field?.id}
      className="min-w-0 w-full"
      value={value}
      min={axis === 'w' || axis === 'h' ? 1 : -RUST_MAX_COORDINATE}
      max={RUST_MAX_COORDINATE}
      onCommit={(next) => runRustAction({ [axis]: next }, [shapeKey])}
    />
  );
}

export function RustDraftProperties() {
  const elements = useEditorStore((state) => state.elements);
  const selected = useEditorStore((state) =>
    state.selectedIds.length === 1 ? state.selectedIds[0] : undefined,
  );
  const count = useEditorStore((state) => state.selectedIds.length);
  const selectMultiple = useEditorStore((state) => state.selectMultiple);
  const isSaving = useEditorStore((state) => state.isSaving);
  const canEdit = useCurrentProjectGrant().edit;
  const items = useMemo(
    () =>
      elements.flatMap((element) =>
        element.rustShape
          ? [{ value: element.key, label: element.label || element.rustShape.shape }]
          : [],
      ),
    [elements],
  );
  const shape = elements.find((element) => element.key === selected && element.rustShape);
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between gap-2 pr-9">
        <p className="text-sm font-medium">{canEdit ? 'Положение фигуры' : 'Только просмотр'}</p>
        {canEdit && <SaveButton canSave />}
      </div>
      {canEdit && (
        <>
          <PickerSelect
            aria-label="Фигура"
            className="w-full"
            placeholder="Выберите фигуру"
            emptyText="В схеме нет доступных для правки фигур"
            value={shape?.key ?? null}
            items={items}
            onValueChange={(key) => selectMultiple([key])}
          />
          {count > 1 && <p className="text-sm">Выбрано фигур — {count}</p>}
          {selected && (
            <p className="text-xs text-muted-foreground">
              Shift + клик добавляет к выделению. Потяните угол рамки для изменения размера или круг
              для поворота.
            </p>
          )}
          {shape && (
            <fieldset disabled={isSaving} className="grid grid-cols-2 gap-2">
              {(Object.keys(fields) as (keyof Box)[]).map((axis) => (
                <Field key={axis} label={fields[axis]} size="sm" className="min-w-0">
                  <CoordinateInput
                    key={shape.key}
                    shapeKey={shape.key}
                    axis={axis}
                    value={axis === 'rotation' ? (shape.rustRotation ?? 0) : shape[axis]}
                  />
                </Field>
              ))}
            </fieldset>
          )}
        </>
      )}
    </div>
  );
}
