'use client';

import { useDocumentNotice } from '@/shared/ui/DocumentNotice';
import { Tabs, tabPanelProps } from '@/shared/ui/Tabs';
import { RustComponentActions, RustGroupControls } from './RustComponentActions';
import { ComponentTools } from './RustComponentTools';
import { previewElements } from '../../model/rustFramePreview';
import { RustNodeProperties } from './RustNodeProperties';
import { RustAppearance } from './RustAppearance';
import { RustTagBinding } from './RustTagBinding';
import { RustEvents } from './RustEvents';
import { useMemo, useState } from 'react';
import { useCurrentProjectGrant } from '@/core/access';
import { RUST_MAX_COORDINATE } from '@/core/scene';
import { Button } from '@/shared/ui/Button';
import { Field, useFieldContext } from '@/shared/ui/field/Field';
import { NumberInput } from '@/shared/ui/field/NumberInput';
import { PickerSelect } from '@/shared/ui/field/PickerSelect';
import { useEditorStore } from '../../model/editorStore';
import { runRustAction } from '../../model/rustCanvas';
import { measuredBox, type Box } from '../../lib/rustGeometry';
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
  const size = axis === 'w' || axis === 'h';
  return (
    <NumberInput
      id={field?.id}
      className="min-w-0 w-full"
      value={value}
      min={size ? Math.min(value, 1) : -RUST_MAX_COORDINATE}
      max={size && value === 0 ? 0 : RUST_MAX_COORDINATE}
      displayPrecision={3}
      onCommit={(next) => runRustAction({ [axis]: next }, [shapeKey])}
    />
  );
}

function MergeSummary() {
  const merge = useEditorStore((s) => s.scene?.rustMerge);
  if (!merge) return null;
  return (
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
              — {c.label} {c.author}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
export function RustDraftProperties() {
  const [tab, setTab] = useState<'view' | 'tags' | 'events'>('view');
  const elements = useEditorStore((state) => state.elements);
  const selected = useEditorStore((state) =>
    state.selectedIds.length === 1 ? state.selectedIds[0] : undefined,
  );
  const count = useEditorStore((state) => state.selectedIds.length);
  const selectMultiple = useEditorStore((state) => state.selectMultiple);
  const isSaving = useEditorStore((state) => state.isSaving);
  const scene = useEditorStore((state) => state.scene);
  const draft = useEditorStore((s) => s.sceneSource === 'draft' && !s.versionPreview);
  const gone =
    useDocumentNotice('scene', scene?.backend === 'rust' && draft ? scene.id : undefined, null)
      ?.type === 'gone';

  const promote = useEditorStore(
    (state) =>
      !state.isDirty && !state.versionPreview && state.scene?.rustVersionKind === 'autosave',
  );
  const save = useEditorStore((state) => state.exportScene);
  const canEdit = useCurrentProjectGrant().edit;
  const root = elements.find((e) => e.rustDrawing);
  const items = useMemo(
    () =>
      elements.flatMap((element) =>
        element.rustInstance || (element.rustDrawing && element !== root)
          ? [
              {
                value: element.key,
                label:
                  (element.rustInstance ? 'Экземпляр · ' : 'Компонент · ') +
                  (element.label || element.key),
              },
            ]
          : element.rustShape
            ? [{ value: element.key, label: element.label || element.rustShape.shape }]
            : [],
      ),
    [elements, root],
  );
  const node = elements.find(
    (e) => e !== root && e.key === selected && (e.rustInstance || e.rustDrawing),
  );
  const preview = useEditorStore(previewElements);
  const shape = preview.find((element) => element.key === selected && element.rustShape);
  const measured = shape && measuredBox(shape);
  const owner = shape
    ? elements.find((e) => e.rustDrawing?.key === shape.rustShape?.component)
    : node;
  const component = owner?.rustDrawing;
  const visual =
    preview === elements ? component : preview.find((e) => e.key === owner?.key)?.rustDrawing;
  const item = component?.drawing.find((s) => s.key === shape?.rustShape?.shape);
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between gap-2 pr-9 [&_[role=tooltip]]:left-auto [&_[role=tooltip]]:right-0 [&_[role=tooltip]]:translate-x-0">
        <p className="text-sm font-medium">
          {canEdit ? (node ? 'Свойства компонента' : 'Свойства фигуры') : 'Только просмотр'}
        </p>
        {canEdit && !promote && <SaveButton canSave={!gone} />}
      </div>
      {canEdit && promote && (
        <Button size="sm" disabled={isSaving || gone} onClick={() => void save()}>
          Сохранить ручную версию
        </Button>
      )}
      <SceneIssues />
      <MergeSummary />
      {canEdit && (
        <>
          {draft && <RustGroupControls disabled={isSaving || gone} />}
          {draft && count > 0 && (
            <RustComponentActions
              key={'actions:' + node?.key}
              disabled={isSaving || gone}
              node={node}
            />
          )}
          {root?.rustDrawing && (
            <ComponentTools
              key={root.key}
              id={root.key}
              root
              component={root.rustDrawing}
              disabled={gone || isSaving || !draft}
            />
          )}
          <PickerSelect
            aria-label="Фигура"
            className="w-full"
            placeholder="Фигура или компонент"
            emptyText="В схеме нет доступных для правки фигур"
            value={node?.key ?? shape?.key ?? null}
            items={items}
            onValueChange={(key) => selectMultiple([key])}
          />
          {owner && owner !== root && component && (
            <ComponentTools
              key={'tools:' + owner.key}
              id={owner.key}
              root={false}
              component={component}
              disabled={gone || isSaving || !draft}
            />
          )}
          {node && (
            <fieldset key={node.key} disabled={isSaving} className="min-w-0 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(fields) as (keyof Box)[]).map((axis) => (
                  <Field key={axis} label={fields[axis]} size="sm" className="min-w-0">
                    <CoordinateInput
                      shapeKey={node.key}
                      axis={axis}
                      value={(node.rustInstance ?? node.rustDrawing)!.place[axis] ?? 0}
                    />
                  </Field>
                ))}
              </div>
              <RustNodeProperties node={node} />
            </fieldset>
          )}
          {count > 1 && <p className="text-sm">Выбрано фигур — {count}</p>}
          {shape && component && item && (
            <>
              <Tabs
                id="rust-properties"
                aria-label="Свойства фигуры"
                value={tab}
                onValueChange={setTab}
                stretch
                items={[
                  { value: 'view', label: 'Вид' },
                  { value: 'tags', label: 'Теги' },
                  { value: 'events', label: 'События' },
                ]}
              />
              <fieldset
                {...tabPanelProps('rust-properties', tab)}
                key={shape.key}
                disabled={isSaving}
                className="min-w-0 space-y-3"
              >
                {tab === 'tags' ? (
                  <RustTagBinding component={visual ?? component} shape={item} id={shape.key} />
                ) : tab === 'events' ? (
                  <RustEvents component={component} id={owner.key} />
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
                      Shift + клик добавляет к выделению. Потяните угол рамки для изменения размера
                      или круг для поворота.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.keys(fields) as (keyof Box)[]).map((axis) => (
                        <Field key={axis} label={fields[axis]} size="sm" className="min-w-0">
                          <CoordinateInput
                            key={shape.key}
                            shapeKey={shape.key}
                            axis={axis}
                            value={
                              measured?.[axis] ??
                              (axis === 'rotation' ? (shape.rustRotation ?? 0) : shape[axis])
                            }
                          />
                        </Field>
                      ))}
                    </div>
                    <RustAppearance component={visual ?? component} shape={item} id={shape.key} />
                  </>
                )}
              </fieldset>
            </>
          )}
        </>
      )}
    </div>
  );
}

function SceneIssues() {
  const validation = useEditorStore((state) => state.scene?.rustValidation);
  const elements = useEditorStore((state) => state.elements);
  const selectMultiple = useEditorStore((state) => state.selectMultiple);
  const canEdit = useCurrentProjectGrant().edit;
  if (!validation) return null;
  const root = elements.find((e) => e.rustDrawing);
  return (
    <section
      role={validation.warning ? 'status' : 'alert'}
      className="space-y-2 break-words text-sm"
    >
      <p className={validation.warning ? 'font-medium' : 'font-medium text-destructive'}>
        {validation.warning ? 'Черновик сохранён с предупреждениями' : 'Схема не сохранена'}
      </p>
      {validation.issues.map(({ field, message, label, nodeKey }, index) => {
        const target =
          nodeKey &&
          elements.find((e) => e.rustDrawing?.key === nodeKey || e.rustInstance?.key === nodeKey);
        return (
          <div key={index} className="space-y-1">
            {target && target !== root && canEdit ? (
              <Button
                size="sm"
                variant="secondary"
                className="max-w-full"
                onClick={() => selectMultiple([target.key])}
              >
                <span className="truncate">{label}</span>
              </Button>
            ) : (
              label && <p>{label}</p>
            )}
            <p>{message}</p>
            <p className="break-all text-xs text-muted-foreground">{field}</p>
          </div>
        );
      })}
    </section>
  );
}
