'use client';
import { useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { OperatorContext, type Operator } from './OperatorDialog';
import { useSceneActions } from './RustOperatorControls';
import { operateLevelOf, grantOf } from '@/core/access';
import { actionResults } from '../model/rustOperator';
import { writeValues } from '../api/rustWrite';
import { RustInspector } from './RustInspector';
import { Tabs } from '@/shared/ui/Tabs';
import { useQuery } from '@tanstack/react-query';
import { lastProjectId, rememberProject } from '@/core/project';
import { PageFrame } from '@/shared/ui/page/PageFrame';
import { PageHeader } from '@/shared/ui/page/PageHeader';
import { Select } from '@/shared/ui/field/Select';
import Link from 'next/link';
import { RustArchive } from './RustArchive';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { Spinner } from '@/shared/ui/Spinner';
import { Badge } from '@/shared/ui/Badge';
import { EmptyState } from '@/shared/ui/EmptyState';
import { monitorProjects, monitorScene, monitorScenes } from '../api/rustMonitor';
import { connectMonitor, type ConnectionState, type Feed } from '../model/rustMonitorConnection';
import { useRustBindings } from './useRustBindings';
import { RustMonitorCanvas } from './RustMonitorCanvas';
import { describeTags, RustTagPanel } from './RustTagPanel';

function Release({
  project,
  feed,
  select,
}: {
  project: number;
  feed: Feed;
  select: (id: string, paths?: string[]) => void;
}) {
  const { release, generation, values } = feed;
  const key = ['rust-prod', project, release, generation];
  const list = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => monitorScenes(project, release, signal),
    gcTime: 0,
    retry: 2,
  });
  const storageKey = 'monitor.rust.scene.' + project;
  const [choice, choose] = useState(() => {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const items = list.data ?? [];
  const id = items.find((item) => item.id === choice)?.id ?? items[0]?.id;
  const scene = useQuery({
    queryKey: [...key, id],
    enabled: !!id,
    queryFn: ({ signal }) => monitorScene(project, release, id!, signal),
    gcTime: 0,
    retry: 2,
  });
  const { gesture, controls } = useSceneActions(scene.data);
  const tags = useMemo(() => (scene.data ? describeTags(scene.data.root) : null), [scene.data]);
  useEffect(() => {
    if (id) select(id, tags?.paths);
  }, [id, select, tags]);
  const active = useRustBindings(tags?.scripts ? scene.data?.root : undefined, values);
  const error = list.error || scene.error;
  if (error)
    return (
      <Banner
        tone="destructive"
        actions={
          <Button
            onClick={() => {
              void list.refetch();
              if (id) void scene.refetch();
            }}
          >
            Повторить
          </Button>
        }
      >
        {error.message}
      </Banner>
    );
  if (list.isPending) return <Spinner label="Загрузка выпуска…" />;
  if (!id) return <EmptyState title="В выпуске нет схем" />;
  return (
    <>
      <div className="flex items-center gap-3 border-b bg-card px-4 py-2">
        <Select
          aria-label="Схема"
          className="max-w-96"
          value={id}
          onValueChange={(value) => {
            if (!value) return;
            select(value);
            choose(value);
            try {
              localStorage.setItem(storageKey, value);
            } catch {
              /* Память браузера недоступна. */
            }
          }}
          options={items.map((item) => ({
            value: item.id,
            label: [item.name, ...Object.entries(item.args).map(([k, v]) => k + '=' + v)].join(
              ' · ',
            ),
          }))}
        />
        {scene.data && tags && (
          <RustArchive
            key={id}
            root={scene.data.root}
            project={project}
            paths={tags.paths}
            values={values}
          />
        )}
        <Badge>prod №{release}</Badge>
        {controls}
      </div>
      {scene.data && tags ? (
        <div className="flex min-h-0 flex-1 max-md:flex-col">
          <RustMonitorCanvas
            frames={active?.frames}
            gesture={gesture}
            scene={scene.data}
            values={values}
          />
          <RustTagPanel warning={active?.warning} {...tags} values={values} />
        </div>
      ) : (
        <Spinner label="Загрузка схемы…" />
      )}
    </>
  );
}

function LiveProject({
  project,
  wsOrigin,
  level,
}: {
  project: number;
  wsOrigin: string;
  level: number;
}) {
  const [state, setState] = useState<ConnectionState>({});
  const [mode, setMode] = useState<'scene' | 'objects' | 'values'>('scene');
  const [attempt, retry] = useState(0);
  const ref = useRef<ReturnType<typeof connectMonitor> | null>(null);
  useEffect(() => {
    const connection = connectMonitor(project, wsOrigin, setState);
    ref.current = connection;
    return () => {
      connection.close();
      ref.current = null;
    };
  }, [project, wsOrigin, attempt]);
  const select = useCallback((id: string, paths?: string[]) => ref.current?.select(id, paths), []);
  const release = state.feed?.release,
    generation = state.feed?.generation;
  const operator = useMemo<Operator | null>(
    () =>
      !level || !generation || !release
        ? null
        : {
            project,
            level,
            release,
            async submit(id, args) {
              const connection = ref.current;
              if (!connection?.active(generation))
                throw new Error('Выпуск изменился. Команда не отправлена.');
              if (id !== null) return actionResults(await connection.action(generation, id, args));
              return writeValues(
                project,
                release,
                args.map(({ name, value }) => ({ path: name, value })),
              );
            },
          },
    [level, generation, project, release],
  );
  if (state.feed)
    return (
      <OperatorContext.Provider value={operator}>
        <div className="flex items-center gap-3 border-b bg-card px-4 py-1">
          <Tabs
            aria-label="Вид монитора"
            value={mode}
            onValueChange={setMode}
            items={[
              { value: 'scene', label: 'Схема' },
              { value: 'objects', label: 'Объекты' },
              { value: 'values', label: 'Значения проекта' },
            ]}
          />
          {mode !== 'scene' && <Badge>prod №{state.feed.release}</Badge>}
        </div>
        {mode !== 'scene' ? (
          <RustInspector
            key={state.feed.generation + '-' + mode}
            project={project}
            release={state.feed.release}
            all={mode === 'values'}
          />
        ) : (
          <Release
            key={attempt + '-' + state.feed.generation}
            project={project}
            feed={state.feed}
            select={select}
          />
        )}
      </OperatorContext.Provider>
    );
  if (state.message)
    return (
      <Banner
        tone={state.stopped ? 'destructive' : 'warning'}
        actions={
          state.stopped && (
            <Button
              onClick={() => {
                setState({});
                retry((n) => n + 1);
              }}
            >
              Подключиться
            </Button>
          )
        }
      >
        {state.message}
      </Banner>
    );
  return <Spinner label="Подключение к проекту…" />;
}

export function RustMonitor({ wsOrigin }: { wsOrigin: string }) {
  const projects = useQuery({
    queryKey: ['rust-monitor-projects'],
    queryFn: monitorProjects,
    gcTime: 0,
  });
  const [choice, setChoice] = useState(lastProjectId);
  const items = projects.data ?? [];
  const project = items.find((p) => p.id === choice) ?? (items.length === 1 ? items[0] : undefined);
  const level = operateLevelOf(grantOf(project, false));
  return (
    <PageFrame>
      <PageHeader
        title="Монитор"
        actions={<Badge>{level ? 'Управление · уровень ' + level : 'Только чтение'}</Badge>}
      >
        <Select
          aria-label="Проект"
          placeholder="Выберите проект"
          value={project ? String(project.id) : ''}
          className="max-w-72"
          options={items.map((p) => ({ value: String(p.id), label: p.name }))}
          onValueChange={(value) => {
            if (value) {
              setChoice(Number(value));
              rememberProject(Number(value));
            }
          }}
        />
        <Link className="text-sm underline whitespace-nowrap" href="/monitor?mode=archive">
          Перемотка схемы
        </Link>
      </PageHeader>
      {projects.error ? (
        <Banner
          tone="destructive"
          actions={<Button onClick={() => void projects.refetch()}>Повторить</Button>}
        >
          {projects.error.message}
        </Banner>
      ) : projects.isPending ? (
        <Spinner label="Загрузка проектов…" />
      ) : project ? (
        <LiveProject level={level} key={project.id} project={project.id} wsOrigin={wsOrigin} />
      ) : (
        <EmptyState title={items.length ? 'Выберите проект' : 'Нет доступных проектов'} />
      )}
    </PageFrame>
  );
}
