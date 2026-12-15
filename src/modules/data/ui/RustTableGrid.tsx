import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Textarea } from '@/shared/ui/field/Textarea';
import { Select } from '@/shared/ui/field/Select';
import { types, type Draft } from '../lib/rustTable';

interface Props {
  draft: Draft;
  change: (draft: Draft) => void;
  locked: boolean;
}
function replace<T>(items: T[], index: number, item: T) {
  return items.map((old, i) => (i === index ? item : old));
}
function without<T>(items: T[], index: number) {
  return items.filter((_, i) => i !== index);
}
function Columns({ draft, change, locked }: Props) {
  const { columns, rows } = draft;
  function update(i: number, patch: Partial<Draft['columns'][number]>) {
    change({ ...draft, columns: replace(columns, i, { ...columns[i], ...patch }) });
  }
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-3">
        <h2 className="font-semibold">Колонки · {columns.length}</h2>
        {!locked && (
          <Button
            variant="secondary"
            disabled={columns.length >= 64}
            onClick={() =>
              change({
                ...draft,
                columns: [
                  ...columns,
                  { name: '', valueType: 'string', required: false, default: '' },
                ],
                rows: rows.map((r) => ({ ...r, cells: [...r.cells, ''] })),
              })
            }
          >
            Добавить колонку
          </Button>
        )}
      </div>
      {columns.map((col, i) => (
        <div key={i} className="flex flex-wrap items-end gap-3">
          <Field label="Имя колонки">
            <Input value={col.name} onChange={(e) => update(i, { name: e.target.value })} />
          </Field>
          <Field label="Подпись">
            <Input value={col.title ?? ''} onChange={(e) => update(i, { title: e.target.value })} />
          </Field>
          <Field label="Тип">
            <Select
              disabled={locked}
              value={col.valueType}
              options={types.map((value) => ({ value, label: value }))}
              onValueChange={(v) => update(i, { valueType: v as typeof col.valueType })}
            />
          </Field>
          <Field label="По умолчанию">
            <Input value={col.default} onChange={(e) => update(i, { default: e.target.value })} />
          </Field>
          <Checkbox
            className="mb-2"
            label="Обязательная"
            checked={col.required}
            onChange={(e) => update(i, { required: e.target.checked })}
          />
          {!locked && (
            <Button
              variant="ghost"
              onClick={() =>
                change({
                  ...draft,
                  columns: without(columns, i),
                  rows: rows.map((r) => ({ ...r, cells: without(r.cells, i) })),
                })
              }
            >
              Убрать колонку
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}
const size = 25;
function Rows({ draft, change, locked }: Props) {
  const { columns, rows } = draft;
  const [page, setPage] = useState(0);
  const last = Math.max(0, Math.ceil(rows.length / size) - 1);
  const current = Math.min(page, last);
  const start = current * size;
  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">Строки · {rows.length}</h2>
        {!locked && (
          <Button
            variant="secondary"
            disabled={rows.length >= 10000}
            onClick={() => {
              change({ ...draft, rows: [...rows, { key: '', cells: columns.map(() => '') }] });
              setPage(Math.floor(rows.length / size));
            }}
          >
            Добавить строку
          </Button>
        )}
        {last > 0 && (
          <>
            <Button variant="ghost" disabled={!current} onClick={() => setPage(current - 1)}>
              Назад
            </Button>
            {current + 1} / {last + 1}
            <Button
              variant="ghost"
              disabled={current === last}
              onClick={() => setPage(current + 1)}
            >
              Далее
            </Button>
          </>
        )}
      </div>
      <div className="overflow-auto">
        <table className="text-left text-sm">
          <thead>
            <tr>
              <th>Ключ</th>
              {columns.map((c, i) => (
                <th key={i}>
                  {c.title || c.name} · {c.valueType}
                  {c.required ? ' *' : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(start, start + size).map((row, offset) => {
              const i = start + offset;
              const set = (next: typeof row) => change({ ...draft, rows: replace(rows, i, next) });
              return (
                <tr key={i}>
                  <td className="min-w-40 py-1 pr-2">
                    <Input
                      disabled={locked}
                      aria-label={`Ключ строки ${i + 1}`}
                      value={row.key}
                      onChange={(e) => set({ ...row, key: e.target.value })}
                    />
                  </td>
                  {row.cells.map((cell, j) => (
                    <td key={j} className="min-w-48 pr-2">
                      <Input
                        disabled={locked}
                        aria-label={`Строка ${i + 1}, ${columns[j].name}`}
                        value={cell}
                        placeholder={columns[j].default}
                        onChange={(e) =>
                          set({ ...row, cells: replace(row.cells, j, e.target.value) })
                        }
                      />
                    </td>
                  ))}
                  {!locked && (
                    <td>
                      <Button
                        className="whitespace-nowrap"
                        variant="ghost"
                        onClick={() => change({ ...draft, rows: without(rows, i) })}
                      >
                        Убрать строку
                      </Button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function RustTableGrid(props: Props) {
  const { draft, change, locked } = props;
  return (
    <div className="min-w-0 space-y-5">
      <fieldset disabled={locked} className="grid min-w-0 gap-4 md:grid-cols-3">
        <Field label="Имя таблицы" hint="Для вызова data() в скриптах">
          <Input value={draft.name} onChange={(e) => change({ ...draft, name: e.target.value })} />
        </Field>
        <Field label="Название">
          <Input
            value={draft.title}
            onChange={(e) => change({ ...draft, title: e.target.value })}
          />
        </Field>
        <Field label="Описание">
          <Textarea
            rows={2}
            value={draft.description}
            onChange={(e) => change({ ...draft, description: e.target.value })}
          />
        </Field>
      </fieldset>
      <p className="text-sm text-muted-foreground">
        Значения вводите в формате JSON. Например, 25, true или «текст» в прямых двойных кавычках
        (&quot;текст&quot;). Пустое поле берёт значение по умолчанию.
      </p>
      <fieldset disabled={locked} className="min-w-0">
        <Columns {...props} />
      </fieldset>
      <Rows {...props} />
    </div>
  );
}
