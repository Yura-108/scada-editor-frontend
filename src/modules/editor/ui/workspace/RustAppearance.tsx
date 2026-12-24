import type { Component } from '@/shared/contracts/rust/Component';
import type { Shape } from '@/shared/contracts/rust/Shape';
import { editRustProperty } from '../../model/editRustProperty';
import { RustExtraAppearance } from './RustExtraAppearance';
import { ColorField } from '@/shared/ui/field/ColorField';
import { NumberInput } from '@/shared/ui/field/NumberInput';
import { TextInput } from '@/shared/ui/field/TextInput';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { Select } from '@/shared/ui/field/Select';
import { historyEditing } from '../../model/historyGroup';
import { hasCaption, initialProps, type PropertyEdit } from '../../lib/rustProperties';

export function RustAppearance({
  component,
  shape,
  id,
}: {
  component: Component;
  shape: Shape;
  id: string;
}) {
  const { kind } = shape;
  if (kind === 'group')
    return (
      <p className="text-xs text-muted-foreground">
        Для настройки вида выберите фигуру внутри группы.
      </p>
    );
  const props = { ...shape.props, ...initialProps(component, shape) };
  const change = (style: Extract<PropertyEdit, { style: unknown }>['style']) =>
    editRustProperty(id, { style });
  function color(
    field:
      | 'color'
      | 'strokeColor'
      | 'textColor'
      | 'backgroundColor'
      | 'barColor'
      | 'gridColor'
      | 'headerColor',
    label: string,
  ) {
    const fallback = field === 'color' || field === 'backgroundColor' ? props.bg : undefined;
    return (
      <ColorField
        {...historyEditing}
        id={'rust-' + field}
        label={label}
        value={props[field] ?? fallback ?? ''}
        onChange={(v) => change({ [field]: v })}
      />
    );
  }
  function number(
    field: 'rx' | 'ry' | 'strokeWidth' | 'fontSize' | 'opacity',
    label: string,
    value: number,
    min = 1,
    max = 1000,
  ) {
    return (
      <div className="min-w-0 space-y-1">
        <label htmlFor={'rust-' + field} className="text-xs font-medium">
          {label}
        </label>
        <NumberInput
          {...historyEditing}
          id={'rust-' + field}
          className="w-full"
          min={min}
          max={max}
          value={value}
          onCommit={(n) => change({ [field]: field === 'opacity' ? n / 100 : n })}
        />
      </div>
    );
  }
  return (
    <div className="space-y-3 border-t border-border pt-3">
      <Checkbox
        label="Показывать фигуру"
        checked={props.visible !== false}
        onChange={(e) => change({ visible: e.target.checked })}
      />
      <RustExtraAppearance kind={kind} component={component} props={props} change={change} />
      {hasCaption(shape) && (
        <>
          <label className="block space-y-1 text-xs font-medium">
            Надпись
            <TextInput
              {...historyEditing}
              className="w-full"
              value={props.text ?? ''}
              onCommit={(text) => change({ text })}
            />
          </label>
          <div className="flex items-end gap-3">
            {kind !== 'toggle' && number('fontSize', 'Шрифт, px', props.fontSize ?? 14)}
            {['rectangle', 'circle', 'text'].includes(kind) && (
              <Checkbox
                label="Жирный"
                checked={!!props.bold}
                onChange={(e) => change({ bold: e.target.checked })}
              />
            )}
          </div>
          {kind === 'text' && (
            <Select
              aria-label="Выравнивание"
              value={props.align ?? 'left'}
              options={[
                { value: 'left', label: 'По левому краю' },
                { value: 'center', label: 'По центру' },
                { value: 'right', label: 'По правому краю' },
              ]}
              onValueChange={(v) => change({ align: v as typeof props.align, autoWidth: false })}
            />
          )}
        </>
      )}
      {[
        'rectangle',
        'circle',
        'polygon',
        'path',
        'arc',
        'button',
        'checkbox',
        'progressBar',
        'toggle',
        'slider',
        'gauge',
        'text',
      ].includes(kind) && color('color', kind === 'text' ? 'Цвет текста' : 'Основной цвет')}
      {[
        'rectangle',
        'circle',
        'button',
        'checkbox',
        'toggle',
        'progressBar',
        'gauge',
        'chart',
        'table',
        'trend',
        'input',
        'dropdown',
      ].includes(kind) && color('textColor', 'Цвет текста')}
      {[
        'checkbox',
        'progressBar',
        'toggle',
        'slider',
        'dropdown',
        'input',
        'gauge',
        'chart',
        'table',
        'trend',
      ].includes(kind) && color('backgroundColor', 'Фон')}
      {kind === 'chart' && (
        <>
          {color('barColor', 'Цвет данных')}
          {color('gridColor', 'Сетка')}
        </>
      )}
      {kind === 'trend' && color('gridColor', 'Сетка')}
      {kind === 'table' && color('headerColor', 'Заголовок')}
      {kind === 'arc' && (
        <Checkbox
          label="Замкнуть дугу"
          checked={!!props.arcClosed}
          onChange={(e) => change({ arcClosed: e.target.checked })}
        />
      )}
      {[
        'rectangle',
        'circle',
        'polygon',
        'line',
        'curve',
        'path',
        'trend',
        'progressBar',
        'arc',
        'checkbox',
        'input',
        'dropdown',
        'gauge',
        'chart',
        'table',
      ].includes(kind) && color('strokeColor', 'Контур')}
      <div className="grid grid-cols-2 gap-2">
        {['rectangle', 'circle', 'polygon', 'line', 'curve', 'arc', 'path'].includes(kind) &&
          number('strokeWidth', 'Контур, px', props.strokeWidth ?? 1)}
        {kind === 'button' && number('rx', 'Радиус, px', props.rx ?? 0, 0)}
        {kind === 'rectangle' && (
          <>
            {number('rx', 'Радиус X, px', props.rx ?? 0, 0)}
            {number('ry', 'Радиус Y, px', props.ry ?? props.rx ?? 0, 0)}
          </>
        )}
        {number('opacity', 'Непрозрачность, %', (props.opacity ?? 1) * 100, 0, 100)}
      </div>
    </div>
  );
}
