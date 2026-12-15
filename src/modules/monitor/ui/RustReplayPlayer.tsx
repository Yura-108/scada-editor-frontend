import { useMemo, useState } from 'react';
import type { MonitorScene } from '@/shared/contracts/rust';
import { REPLAY_TAGS_MAX } from '@/shared/contracts/rust/constants';
import { Button } from '@/shared/ui/Button';
import { Select } from '@/shared/ui/field/Select';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Spinner } from '@/shared/ui/Spinner';
import { Banner } from '@/shared/ui/Banner';
import { useRustReplay, type Period } from '../model/useRustReplay';
import { RustMonitorCanvas } from './RustMonitorCanvas';
import { describeTags, RustTagPanel } from './RustTagPanel';

type Props = { project: number; scene: MonitorScene };
type Tags = ReturnType<typeof describeTags>;
function Playback({
  project,
  scene,
  tags,
  period,
  seek,
}: { tags: Tags; period: Period; seek: (ts: number) => void } & Props) {
  const { view, error, note, waiting, playing, play, speed, changeSpeed } = useRustReplay(
    project,
    scene.root,
    tags.paths,
    period,
  );
  const [preview, setPreview] = useState<number>();
  function commit() {
    if (preview !== undefined) seek(preview);
  }
  if (error)
    return (
      <Banner
        tone="destructive"
        actions={<Button onClick={() => seek(view?.cursor ?? period.seek)}>Повторить</Button>}
      >
        {error}
      </Banner>
    );
  if (!view) return <Spinner label="Загрузка состояния схемы…" />;
  const ended = view.cursor >= period.to;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b bg-card px-4 py-2 text-sm">
        <Button
          size="sm"
          variant="primary"
          disabled={view.empty && !ended}
          onClick={() => (ended ? seek(period.from) : play(!playing))}
        >
          {ended ? 'К началу' : playing ? 'Пауза' : 'Воспроизвести'}
        </Button>
        <Select
          size="sm"
          className="w-24"
          aria-label="Скорость воспроизведения"
          value={String(speed)}
          onValueChange={(v) => changeSpeed(Number(v))}
          options={[1, 2, 5, 10, 30, 60].map((s) => ({ value: String(s), label: '×' + s }))}
        />
        <input
          type="range"
          className="min-w-44 flex-1 accent-warning"
          aria-label="Момент воспроизведения"
          min={period.from}
          max={period.to}
          step={1000}
          value={preview ?? view.cursor}
          onChange={(e) => {
            play(false);
            setPreview(Number(e.target.value));
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
          onPointerCancel={() => setPreview(undefined)}
        />
        <time className="tabular-nums">
          {preview !== undefined ? 'Перейти к ' : ''}
          {new Date(preview ?? view.cursor).toLocaleString('ru-RU')}
        </time>
        {waiting && <Spinner label="Буферизация…" />}
        {ended && 'Конец периода'}
      </div>
      {view.empty && (
        <Banner tone="warning">С выбранного момента до конца периода данных нет</Banner>
      )}
      {note && <Banner tone="warning">{note}</Banner>}
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <RustMonitorCanvas scene={scene} values={view.values} />
        <RustTagPanel archive {...tags} values={view.values} />
      </div>
    </>
  );
}
function local(ts: number) {
  return new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}
export function RustReplayPlayer({ project, scene }: Props) {
  const tags = useMemo(() => describeTags(scene.root), [scene]);
  const [start, setStart] = useState(() => local(Date.now() - 3600000));
  const [end, setEnd] = useState(() => local(Date.now()));
  const [period, setPeriod] = useState<Period>();
  const [revision, bump] = useState(0);
  const from = Date.parse(start),
    to = Date.parse(end);
  function seek(ts: number) {
    bump((n) => n + 1);
    setPeriod({ from, to, seek: ts });
  }
  if (!tags.paths.length)
    return <Banner tone="warning">В схеме нет тегов для воспроизведения.</Banner>;
  if (tags.paths.length > REPLAY_TAGS_MAX)
    return (
      <Banner tone="warning">
        В схеме больше {REPLAY_TAGS_MAX} тегов. Лимит запроса архива превышен.
      </Banner>
    );
  return (
    <>
      <div className="flex flex-wrap items-end gap-3 border-b px-4 py-2">
        <Field label="Начало">
          <Input
            type="datetime-local"
            step="1"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              setPeriod(undefined);
            }}
          />
        </Field>
        <Field label="Конец">
          <Input
            type="datetime-local"
            step="1"
            value={end}
            onChange={(e) => {
              setEnd(e.target.value);
              setPeriod(undefined);
            }}
          />
        </Field>
        <Button disabled={!(from < to)} onClick={() => seek(from)}>
          Показать период
        </Button>
        <span className="pb-2 text-sm text-muted-foreground">
          {from < to
            ? 'Местное время. Значения из архива на текущей схеме prod.'
            : 'Конец периода должен быть позже начала.'}
        </span>
      </div>
      {period && (
        <Playback
          key={revision}
          period={period}
          tags={tags}
          project={project}
          scene={scene}
          seek={seek}
        />
      )}
    </>
  );
}
