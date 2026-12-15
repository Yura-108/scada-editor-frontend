'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { lastProjectId, rememberProject } from '@/core/project';
import { PageFrame } from '@/shared/ui/page/PageFrame';
import { PageHeader } from '@/shared/ui/page/PageHeader';
import { Badge } from '@/shared/ui/Badge';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { Spinner } from '@/shared/ui/Spinner';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Select } from '@/shared/ui/field/Select';
import { monitorProjects, monitorScene, replayScenes } from '../api/rustMonitor';
import { RustReplayPlayer } from './RustReplayPlayer';

const options = { retry: false, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false };
function ReplayProject({ project }: { project: number }) {
  const [choice, choose] = useState(() => {
    try {
      return localStorage.getItem('monitor.rust.scene.' + project);
    } catch {
      return null;
    }
  });
  const list = useQuery({
    ...options,
    queryKey: ['replay-scenes', project],
    queryFn: ({ signal }) => replayScenes(project, signal),
  });
  const scenes = list.data?.scenes ?? [];
  const id = scenes.find((s) => s.id === choice)?.id ?? scenes[0]?.id;
  const release = list.data?.releaseNo;
  const scene = useQuery({
    ...options,
    queryKey: ['replay-scene', project, release, id],
    enabled: !!id,
    queryFn: ({ signal }) => monitorScene(project, release!, id!, signal),
  });
  if (list.error || scene.error)
    return (
      <Banner
        tone="destructive"
        actions={
          <Button
            onClick={async () => {
              const result = await list.refetch();
              if (result.data?.releaseNo === release && id) void scene.refetch();
            }}
          >
            Повторить
          </Button>
        }
      >
        {list.error?.message ?? scene.error?.message}
      </Banner>
    );
  if (list.isPending) return <Spinner label="Загрузка выпуска…" />;
  if (!id) return <EmptyState title="В выпуске нет схем" />;
  return (
    <>
      <div className="flex items-center gap-3 border-b bg-card px-4 py-2">
        <Select
          className="max-w-96"
          aria-label="Схема"
          value={id}
          onValueChange={choose}
          options={scenes.map((s) => ({
            value: s.id,
            label: [s.name, ...Object.entries(s.args).map(([k, v]) => k + '=' + v)].join(' · '),
          }))}
        />
        <Badge>prod №{release}</Badge>
      </div>
      {scene.data ? (
        <RustReplayPlayer
          key={JSON.stringify([id, release])}
          project={project}
          scene={scene.data}
        />
      ) : (
        <Spinner label="Загрузка схемы…" />
      )}
    </>
  );
}
export function RustReplay() {
  const projects = useQuery({
    ...options,
    queryKey: ['rust-replay-projects'],
    queryFn: monitorProjects,
  });
  const [choice, choose] = useState(lastProjectId);
  const items = projects.data ?? [];
  const project = items.find((p) => p.id === choice) ?? (items.length === 1 ? items[0] : undefined);
  return (
    <PageFrame>
      <PageHeader
        title="Монитор"
        actions={
          <Link className="text-sm underline" href="/monitor">
            К живым данным
          </Link>
        }
      >
        <Select
          className="max-w-72"
          aria-label="Проект"
          placeholder="Выберите проект"
          value={project ? String(project.id) : ''}
          options={items.map((p) => ({ value: String(p.id), label: p.name }))}
          onValueChange={(v) => {
            if (v) {
              choose(Number(v));
              rememberProject(Number(v));
            }
          }}
        />
        <Badge tone="warning">Архив · только чтение</Badge>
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
        <ReplayProject key={project.id} project={project.id} />
      ) : (
        <EmptyState title={items.length ? 'Выберите проект' : 'Нет доступных проектов'} />
      )}
    </PageFrame>
  );
}
