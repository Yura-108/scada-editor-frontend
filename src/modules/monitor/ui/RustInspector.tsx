import { ObjectOptions } from './RustOperatorControls';
import { memo, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { InspectorObject } from '@/shared/contracts/rust';
import { Badge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { SearchInput } from '@/shared/ui/field/SearchInput';
import { Banner } from '@/shared/ui/Banner';
import { Spinner } from '@/shared/ui/Spinner';
import { EmptyState } from '@/shared/ui/EmptyState';
import { cn } from '@/shared/lib/cn';
import { inspectObjects, inspectValues, inspectorRows } from '../api/rustInspector';

type Scope = { project: number; release: number };
const PAGE = 100;
function Search({ value, set, label }: { value: string; set: (s: string) => void; label: string }) {
  return (
    <SearchInput
      size="sm"
      value={value}
      onChange={(e) => set(e.target.value)}
      aria-label={label}
      placeholder={label}
    />
  );
}
function Failure({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <Banner
      tone="destructive"
      actions={
        <Button size="sm" onClick={retry}>
          Повторить
        </Button>
      }
    >
      {error.message}
    </Banner>
  );
}

function Readings({ project, release, object }: Scope & { object?: InspectorObject }) {
  const [filter, setFilter] = useState('');
  const [count, show] = useState(PAGE);
  const result = useQuery({
    queryKey: ['rust-readings', project, release, object?.id ?? null],
    gcTime: 0,
    queryFn: ({ signal }) => inspectValues(project, release, object?.id, signal),
    refetchInterval: object ? (query) => (query.state.error ? false : 5000) : false,
  });
  const rows = useMemo(() => {
    const all = inspectorRows(result.data ?? [], object);
    const needle = filter.trim().toLowerCase();
    return needle
      ? all.filter(({ path, tag }) =>
          [path, tag?.name, tag?.label].some((s) => s?.toLowerCase().includes(needle)),
        )
      : all;
  }, [filter, object, result.data]);
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4" aria-label="Значения тегов">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 break-all">
          <h2 className="font-semibold">{object?.name ?? 'Все теги проекта'}</h2>
          {object && (
            <p className="text-sm text-muted-foreground">
              {object.sceneName} · {object.id}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!result.error && (
            <span className="text-xs text-muted-foreground">
              {object ? 'Каждые 5 с' : 'Снимок проекта'}
              {result.dataUpdatedAt
                ? ' · ' + new Date(result.dataUpdatedAt).toLocaleTimeString('ru-RU')
                : ''}
            </span>
          )}
          {object && result.isSuccess && <ObjectOptions object={object} />}
          <Button size="sm" disabled={result.isFetching} onClick={() => void result.refetch()}>
            Обновить
          </Button>
        </div>
      </div>
      {result.error ? (
        <Failure error={result.error} retry={() => void result.refetch()} />
      ) : result.isPending ? (
        <Spinner label="Загрузка значений…" />
      ) : (
        <>
          <div className="flex items-center gap-3">
            <Search
              value={filter}
              set={(s) => {
                setFilter(s);
                show(PAGE);
              }}
              label="Путь или имя тега"
            />
            <Badge>{rows.length}</Badge>
          </div>
          {rows.length === 0 ? (
            <EmptyState title={filter ? 'Теги не найдены' : 'Нет тегов'} />
          ) : (
            <div className="min-h-0 overflow-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    {['Тег', 'Значение', 'Качество', 'Время шлюза'].map((t) => (
                      <th className="px-3 py-2" key={t}>
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, count).map(({ reading: r, path, tag }, idx) => {
                    const good = r?.quality === 'good' && r.value !== null;
                    return (
                      <tr key={idx} className="border-t">
                        <td className="min-w-48 max-w-96 break-all px-3 py-2">
                          {tag && (
                            <p className="mb-1 font-medium">
                              {tag.label ? tag.label + ' · ' : ''}
                              {tag.name}{' '}
                              <Badge>
                                {tag.internal ? 'Внутренний' : 'ПЛК'} · {tag.valueType}
                              </Badge>
                            </p>
                          )}
                          <span className="font-mono text-xs">{path}</span>
                        </td>
                        <td className="max-w-72 break-all px-3 py-2 font-mono">
                          {good ? JSON.stringify(r.value) : '—'}
                        </td>
                        <td className="px-3 py-2">
                          <Badge tone={good ? 'success' : 'warning'}>
                            {good ? 'Хорошее' : r?.quality === 'bad' ? 'Плохое' : 'Нет данных'}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          {r?.ts ? (
                            <time dateTime={r.ts} title={r.ts}>
                              {new Date(r.ts).toLocaleString('ru-RU')}
                            </time>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {count < rows.length && (
                <Button className="m-2" onClick={() => show((n) => n + PAGE)}>
                  Показать ещё
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export const RustInspector = memo(function RustInspector({
  project,
  release,
  all,
}: Scope & { all: boolean }) {
  const [filter, set] = useState('');
  const [choice, choose] = useState<string>();
  const objects = useQuery({
    queryKey: ['rust-objects', project, release],
    enabled: !all,
    gcTime: 0,
    queryFn: ({ signal }) => inspectObjects(project, release, signal),
  });
  if (all) return <Readings project={project} release={release} />;
  if (objects.error) return <Failure error={objects.error} retry={() => void objects.refetch()} />;
  if (objects.isPending) return <Spinner label="Загрузка объектов…" />;
  if (!objects.data.length) return <EmptyState title="В выпуске нет объектов с тегами" />;
  const needle = filter.trim().toLowerCase();
  const visible = objects.data.filter((o) =>
    [o.name, o.id, o.sceneName].some((s) => s.toLowerCase().includes(needle)),
  );
  const current = visible.find((o) => o.id === choice) ?? visible[0];
  return (
    <div className="flex min-h-0 flex-1 max-md:flex-col">
      <aside
        className="flex min-h-0 flex-col gap-3 border-r bg-card p-3 md:w-72 max-md:h-1/3"
        aria-label="Объекты проекта"
      >
        <Search label="Объект или схема" value={filter} set={set} />
        <div className="min-h-0 overflow-y-auto">
          {visible.map((o) => (
            <button
              type="button"
              className={cn(
                'block w-full break-all rounded-md p-2 text-left text-sm hover:bg-accent',
                current === o && 'bg-accent text-accent-foreground',
              )}
              aria-pressed={current === o}
              key={o.id}
              onClick={() => choose(o.id)}
            >
              <strong>{o.name}</strong>
              <span className="block text-xs text-muted-foreground">
                {o.sceneName} · {o.id}
              </span>
            </button>
          ))}
        </div>
      </aside>
      {!current ? (
        <EmptyState title="Объекты не найдены" />
      ) : !current.tags.length ? (
        <EmptyState title="У компонента нет тегов" />
      ) : (
        <Readings key={current.id} project={project} release={release} object={current} />
      )}
    </div>
  );
});
