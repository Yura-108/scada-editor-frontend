import type { MonitorComponent, TagFrame } from '@/shared/contracts/rust';
import { useRustTrends } from '../model/useRustTrends';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Modal from '@/shared/ui/dialog/Modal';
import { Button } from '@/shared/ui/Button';
import { Banner } from '@/shared/ui/Banner';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { SearchInput } from '@/shared/ui/field/SearchInput';
import { Spinner } from '@/shared/ui/Spinner';
import { ARCHIVE_TAGS_MAX } from '@/shared/contracts/rust/constants';
import { archiveStatus, archiveValues } from '../api/rustArchive';
import { RustArchiveChart } from './RustArchiveChart';

type Props = { project: number; paths: string[] };
function localDate(ts: number) {
  return new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}
function Status() {
  const { data, error } = useQuery({
    queryKey: ['rust-archive-status'],
    queryFn: ({ signal }) => archiveStatus(signal),
    retry: false,
    gcTime: 0,
  });
  if (error) return <Banner tone="warning">{error.message}</Banner>;
  if (!data) return null;
  if (!data.enabled) return <Banner tone="warning">Архив экземпляра runtime выключен</Banner>;
  return (
    <div className="text-sm text-muted-foreground">
      {data.settingsReady ? 'Настройки загружены' : 'Ожидание настроек тегов'} · Очередь{' '}
      {data.queueSize}/{data.queueCapacity} · Отброшено {data.dropped} · Отклонено {data.rejected}
      {data.lastFlushAt &&
        ' · Последняя запись ' + new Date(data.lastFlushAt).toLocaleString('ru-RU')}
      {data.lastError && <Banner tone="warning">{data.lastError}</Banner>}
    </div>
  );
}
function ArchiveBody({ project, paths }: Props) {
  const [selected, setSelected] = useState<string[]>(() => paths.slice(0, 1));
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState(() => localDate(Date.now() - 3600000));
  const [to, setTo] = useState(() => localDate(Date.now()));
  const [range, setRange] = useState<{ start: number; end: number; tags: string[] } | null>(null);
  const visible = useMemo(
    () => paths.filter((p) => p.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 100),
    [paths, search],
  );
  const start = Date.parse(from),
    end = Date.parse(to);
  const valid = start < end;
  const query = useQuery({
    queryKey: ['rust-archive', project, range],
    enabled: !!range,
    queryFn: ({ signal }) => archiveValues(project, range!.tags, range!.start, range!.end, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  function load() {
    if (!valid || !selected.length) return;
    if (range?.start === start && range.end === end && range.tags === selected)
      void query.refetch();
    else setRange({ start, end, tags: selected });
  }
  return (
    <>
      <Status />
      <div className="flex flex-wrap items-end gap-3">
        <Field label="С">
          <Input
            type="datetime-local"
            step="1"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setRange(null);
            }}
          />
        </Field>
        <Field label="По">
          <Input
            type="datetime-local"
            step="1"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setRange(null);
            }}
          />
        </Field>
        <Button
          variant="primary"
          disabled={!valid || !selected.length || query.isFetching}
          onClick={load}
        >
          Показать
        </Button>
      </div>
      {!valid && <Banner tone="warning">Конец периода должен быть позже начала.</Banner>}
      <div className="flex items-center gap-3 text-sm">
        <SearchInput
          aria-label="Поиск тегов архива"
          placeholder="Поиск по пути"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <span className="shrink-0">
          Выбрано {selected.length} из {ARCHIVE_TAGS_MAX}
        </span>
        <Button
          size="sm"
          onClick={() => {
            setRange(null);
            setSelected([]);
          }}
        >
          Очистить
        </Button>
      </div>
      <div className="grid max-h-32 shrink-0 gap-2 overflow-auto sm:grid-cols-2">
        {visible.map((path) => {
          const checked = selected.includes(path);
          return (
            <Checkbox
              key={path}
              className="break-all"
              label={path}
              checked={checked}
              disabled={!checked && selected.length >= ARCHIVE_TAGS_MAX}
              onChange={() => {
                setRange(null);
                setSelected(checked ? selected.filter((t) => t !== path) : [...selected, path]);
              }}
            />
          );
        })}
        {!visible.length && 'Теги не найдены'}
        {visible.length === 100 && 'Показаны первые 100 тегов. Уточните поиск.'}
      </div>
      {query.isFetching ? (
        <Spinner label="Загрузка архива…" />
      ) : query.error ? (
        <Banner tone="destructive">{query.error.message}</Banner>
      ) : range && query.data ? (
        <RustArchiveChart key={query.dataUpdatedAt} data={query.data} />
      ) : null}
    </>
  );
}
export function RustArchive({
  root,
  values,
  ...props
}: Props & { root: MonitorComponent; values: ReadonlyMap<string, TagFrame> }) {
  const message = useRustTrends(props.project, root, values);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" disabled={!props.paths.length} onClick={() => setOpen(true)}>
        Архив значений
      </Button>
      {message && <Banner tone="warning">{message}</Banner>}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Архив значений"
        description="Период по местному времени. В таблице и на графике показаны исходные значения тегов."
        size="xl"
        bodyClassName="flex flex-col gap-3"
      >
        <ArchiveBody {...props} />
      </Modal>
    </>
  );
}
