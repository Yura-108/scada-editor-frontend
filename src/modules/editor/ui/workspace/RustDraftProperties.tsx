'use client';

import { useMemo } from 'react';
import { useCurrentProjectGrant } from '@/core/access';
import { RUST_MAX_COORDINATE } from '@/core/scene';
import { Button } from '@/shared/ui/Button';
import { Field, useFieldContext } from '@/shared/ui/field/Field';
import { NumberInput } from '@/shared/ui/field/NumberInput';
import { PickerSelect } from '@/shared/ui/field/PickerSelect';
import { useEditorStore } from '../../model/editorStore';
import { setRustShapePosition } from '../../model/saveRustDraft';
import { SaveButton } from '../tools-panel/SaveButton';

function CoordinateInput({
  shapeKey,
  axis,
  value,
}: {
  shapeKey: string;
  axis: 'x' | 'y';
  value: number;
}) {
  const field = useFieldContext();
  return (
    <NumberInput
      id={field?.id}
      className="min-w-0 w-full"
      value={value}
      min={-RUST_MAX_COORDINATE}
      max={RUST_MAX_COORDINATE}
      onCommit={(next) => setRustShapePosition(shapeKey, axis, next)}
    />
  );
}

export function RustDraftProperties() {
  const elements = useEditorStore((state) => state.elements);
  const selected = useEditorStore((state) => state.selectedIds[0]);
  const selectMultiple = useEditorStore((state) => state.selectMultiple);
  const isSaving = useEditorStore((state) => state.isSaving);
  const scene = useEditorStore((state) => state.scene);
  const merge = scene?.rustMerge;
  const promote = useEditorStore(
    (state) =>
      !state.isDirty && !state.versionPreview && state.scene?.rustVersionKind === 'autosave',
  );
  const save = useEditorStore((state) => state.exportScene);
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
        {canEdit && !promote && <SaveButton canSave />}
      </div>
      {canEdit && promote && (
        <Button size="sm" disabled={isSaving} onClick={() => void save()}>
          Сохранить ручную версию
        </Button>
      )}
      {merge && (
        <section role="status" className="space-y-1 break-words text-sm">
          <p>
            Слияние версий {merge.baseVersion} и {merge.mergedWithVersion}
          </p>
          {merge.changes.some((c) => c.change === 'reorder_dropped') && (
            <p className="font-medium">
              Сохранён ваш порядок. Перестановка другого пользователя не применена.
            </p>
          )}
          <details>
            <summary className="cursor-pointer">Правки ({merge.changes.length})</summary>
            <ul className="max-h-48 overflow-auto">
              {merge.changes.map((c, i) => (
                <li key={i}>
                  {
                    {
                      added: 'Добавлено',
                      deleted: 'Удалено',
                      modified: 'Изменено',
                      reorder_dropped: 'Пропущена перестановка',
                    }[c.change]
                  }{' '}
                  — {c.label} {c.path} {c.author}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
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
          {shape && (
            <fieldset disabled={isSaving} className="grid grid-cols-2 gap-2">
              {(['x', 'y'] as const).map((axis) => (
                <Field key={axis} label={axis.toUpperCase()} size="sm" className="min-w-0">
                  <CoordinateInput
                    key={shape.key}
                    shapeKey={shape.key}
                    axis={axis}
                    value={shape[axis]}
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
