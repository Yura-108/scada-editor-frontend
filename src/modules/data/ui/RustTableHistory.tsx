import { useLayoutEffect, useRef, useState } from 'react';
import { getCurrentProjectGrant } from '@/core/access';
import { RustHistoryDialog } from '@/core/project';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { tablePreview, tableVersions, restoreTable } from '../api/rustTableHistory';
import type { Draft } from '../lib/rustTable';

type Props = {
  project: number;
  id: number;
  current: number;
  name: string;
  edit: boolean;
  disabled: boolean;
  restored: (result: Awaited<ReturnType<typeof restoreTable>>) => void;
};
export function RustTableHistory({ project, id, current, name, edit, disabled, restored }: Props) {
  const [open, setOpen] = useState(false);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = open && edit && !disabled;
    return () => {
      active.current = false;
    };
  }, [project, id, current, open, edit, disabled]);
  function close() {
    setOpen(false);
  }
  return (
    <>
      <Button
        size="sm"
        disabled={disabled}
        title={disabled ? 'Сначала завершите редактирование таблицы' : undefined}
        onClick={() => setOpen(true)}
      >
        История версий
      </Button>
      {open && !disabled && (
        <RustHistoryDialog
          title="История таблицы"
          description={name + ' · Проект №' + project}
          current={current}
          scope={['data-tables', project, id]}
          back={close}
          returnLabel="К таблице"
          versions={(before) => tableVersions(project, id, before)}
          load={(selection) => tablePreview(project, id, selection)}
          confirmation={(source, draft) => ({
            title: 'Восстановить таблицу из версии №' + source + '?',
            description:
              'Будет создана новая версия таблицы «' +
              draft.name +
              '». Версия №' +
              current +
              ' останется в истории. Изменения попадут в эксплуатацию со следующим выпуском.',
          })}
          restore={
            edit
              ? async (source) => {
                  const result = await restoreTable(
                    project,
                    id,
                    source,
                    current,
                    () => active.current && getCurrentProjectGrant().edit,
                  );
                  restored(result);
                  close();
                }
              : undefined
          }
          render={(draft) => <TablePreview draft={draft} name={name} />}
        />
      )}
    </>
  );
}

function TablePreview({ draft, name }: { draft: Draft; name: string }) {
  const [page, setPage] = useState(0);
  const start = page * 25;
  const { columns, rows } = draft;
  return (
    <div className="space-y-3">
      <p className="break-all font-medium">
        {draft.name}
        {draft.title && ' · ' + draft.title}
      </p>
      {draft.description && <p className="whitespace-pre-wrap break-words">{draft.description}</p>}
      {name !== draft.name && (
        <Banner tone="warning">Имя таблицы изменится. Проверьте вызовы data() в скриптах.</Banner>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>
          Колонок — {columns.length} · Строк — {rows.length}
        </span>
        {rows.length > 25 && (
          <>
            <Button size="sm" disabled={!page} onClick={() => setPage(page - 1)}>
              Назад
            </Button>
            <span>
              {start + 1}–{Math.min(start + 25, rows.length)}
            </span>
            <Button
              size="sm"
              disabled={start + 25 >= rows.length}
              onClick={() => setPage(page + 1)}
            >
              Далее
            </Button>
          </>
        )}
      </div>
      <div
        className="max-h-[36vh] overflow-auto rounded-md border"
        tabIndex={0}
        role="region"
        aria-label="Данные выбранной версии"
      >
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-muted">
            <tr>
              <th scope="col" className="p-2">
                Ключ
              </th>
              {columns.map((col) => (
                <th key={col.name} scope="col" className="min-w-32 p-2 align-top">
                  {col.name}
                  {col.title && ' · ' + col.title}
                  <div className="font-normal">
                    {col.valueType}
                    {col.required && ' · обязательная'}
                  </div>
                  {col.default !== '' && (
                    <div className="max-w-60 font-normal break-all">
                      По умолчанию — {col.default}
                    </div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(start, start + 25).map((row) => (
              <tr key={row.key} className="border-t">
                <th scope="row" className="p-2">
                  {row.key}
                </th>
                {row.cells.map((value, i) => (
                  <td key={columns[i].name} className="max-w-60 p-2 font-mono break-all">
                    {value === '' ? (
                      <span className="font-sans text-muted-foreground">
                        {columns[i].default !== '' ? 'По умолчанию' : 'Не задано'}
                      </span>
                    ) : (
                      value
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
