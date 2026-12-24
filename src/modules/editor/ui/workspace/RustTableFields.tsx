import { useState } from 'react';
import type { TableCell } from '@/shared/contracts/rust/TableCell';
import type { CellField } from '@/shared/contracts/rust/CellField';
import { TABLE_SIDE_MAX } from '@/shared/contracts/rust/constants';
import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { ColorField } from '@/shared/ui/field/ColorField';
import { historyEditing } from '../../model/historyGroup';
import { resizeTracks } from '../../lib/rustAppearance';
import { Caption, Choice, Numeric, type AppearanceFields } from './RustAppearanceFields';

const names: Record<CellField, string> = {
  value: 'Текущее значение',
  name: 'Имя',
  label: 'Подпись',
  tag: 'Адрес',
  gatewayName: 'Имя в ПЛК',
  valueType: 'Тип',
  default: 'Начальное значение',
};
export function RustTableFields({ props: p, component, change }: AppearanceFields) {
  const [r, setRow] = useState(1),
    [c, setCol] = useState(1);
  const { rows = 4, cols = 3, cells = [] } = p;
  const row = Math.min(rows, r) - 1,
    col = Math.min(cols, c) - 1;
  const index = cells.findIndex((cell) => cell.row === row && cell.col === col);
  const cell: TableCell = cells[index] ?? { row, col };
  const tags = [...component.properties, ...component.internalTags];
  function update(patch?: Partial<TableCell>) {
    const next = [...cells];
    if (!patch) next.splice(index, 1);
    else {
      const edited = { ...cell, ...patch };
      if (!edited.source) delete edited.source;
      if (index < 0) next.push(edited);
      else next[index] = edited;
    }
    change({ cells: next });
  }
  function track(key: 'colWidths' | 'rowHeights', i: number, count: number, label: string) {
    const tracks = resizeTracks(p[key], count);
    return (
      <Numeric
        label={label}
        min={0.01}
        value={tracks[i]}
        change={(value) => {
          tracks[i] = value;
          change({ [key]: tracks });
        }}
      />
    );
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Numeric
          label="Строк"
          value={rows}
          integer
          min={1}
          max={TABLE_SIDE_MAX}
          change={(rows) => change({ rows })}
        />
        <Numeric
          label="Столбцов"
          value={cols}
          integer
          min={1}
          max={TABLE_SIDE_MAX}
          change={(cols) => change({ cols })}
        />
        <Numeric
          label="Шрифт, px"
          value={p.fontSize ?? 12}
          min={8}
          max={24}
          change={(fontSize) => change({ fontSize })}
        />
        {p.showHeader !== false && (
          <Numeric
            label="Шапка, px"
            value={p.headerH ?? Math.max(20, (p.fontSize ?? 12) + 10)}
            min={20}
            max={Math.max(20, (p.h ?? 160) - 1)}
            change={(headerH) => change({ headerH })}
          />
        )}
      </div>
      <Checkbox
        label="Показывать заголовок"
        checked={p.showHeader !== false}
        onChange={(e) => change({ showHeader: e.target.checked })}
      />
      {p.showHeader !== false && (
        <Caption
          label="Заголовок"
          value={p.headerText}
          change={(headerText) => change({ headerText })}
        />
      )}
      <Checkbox
        label="Чередовать строки"
        checked={!!p.alternateRow}
        onChange={(e) => change({ alternateRow: e.target.checked })}
      />
      {p.alternateRow && (
        <ColorField
          {...historyEditing}
          id="rust-alternate"
          label="Цвет чётных строк"
          value={p.alternateColor ?? ''}
          onChange={(alternateColor) => change({ alternateColor })}
        />
      )}
      <fieldset className="space-y-2 border-t border-border pt-2 min-w-0">
        <legend className="text-sm font-medium">Ячейка</legend>
        <div className="grid grid-cols-2 gap-2">
          <Numeric label="Строка" value={row + 1} min={1} max={rows} integer change={setRow} />
          <Numeric label="Столбец" value={col + 1} min={1} max={cols} integer change={setCol} />
          {track('rowHeights', row, rows, 'Вес высоты')}
          {track('colWidths', col, cols, 'Вес ширины')}
        </div>
        <p className="text-xs text-muted-foreground">
          Значения и источники ячеек общие для всех кадров.
        </p>
        <Choice
          label="Источник ячейки"
          value={cell.source ? 'tag:' + cell.source.property : 'static'}
          items={[
            ['static', 'Текст'],
            ...tags.map((t) => ['tag:' + t.name, t.name] as [string, string]),
          ]}
          change={(v) =>
            update({
              source: v === 'static' ? undefined : { property: v.slice(4), field: 'value' },
            })
          }
        />
        {cell.source ? (
          <Choice
            label="Поле тега"
            value={cell.source.field}
            items={Object.entries(names)}
            change={(field) =>
              update({ source: { property: cell.source!.property, field: field as CellField } })
            }
          />
        ) : (
          <Caption label="Текст ячейки" value={cell.value} change={(value) => update({ value })} />
        )}
        <Choice
          label="Выравнивание ячейки"
          value={cell.align ?? 'left'}
          items={[
            ['left', 'Слева'],
            ['center', 'По центру'],
            ['right', 'Справа'],
          ]}
          change={(v) => update({ align: v as TableCell['align'] })}
        />
        <ColorField
          {...historyEditing}
          id="rust-cell-bg"
          label="Фон ячейки"
          value={cell.backgroundColor ?? ''}
          onChange={(backgroundColor) => update({ backgroundColor })}
        />
        <ColorField
          {...historyEditing}
          id="rust-cell-text"
          label="Текст ячейки, цвет"
          value={cell.textColor ?? ''}
          onChange={(textColor) => update({ textColor })}
        />
        <Button size="sm" disabled={index < 0} onClick={() => update()}>
          Очистить ячейку
        </Button>
      </fieldset>
    </>
  );
}
