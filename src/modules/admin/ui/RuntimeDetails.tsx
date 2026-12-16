import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { ProjectSelect } from '@/core/project';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import type { InstanceSummary } from '@/shared/contracts/rust';
import { listRuntimeProjects, type Change } from '../api/instances';
import type { Editor } from './RuntimeForm';

type Props = {
  instance: InstanceSummary;
  instances: InstanceSummary[];
  edit: (editor: Editor) => void;
  save: (change: Change) => void;
};
const time = (s?: string) => (s ? new Date(s).toLocaleString('ru-RU') : '—');
const row = 'flex flex-wrap items-center justify-between gap-3';
const section = 'space-y-3 rounded-lg border bg-card p-4';

function Assignments({ instance, instances, save }: Omit<Props, 'edit'>) {
  const {
    data = [],
    error,
    isPending,
    refetch,
  } = useQuery({ queryKey: ['runtime-admin-projects'], queryFn: listRuntimeProjects });
  const [selected, setSelected] = useState<number | null>(null);
  const assigned = new Set(instances.flatMap((i) => i.projects));
  const available = data.filter((p) => !assigned.has(p.id));
  const target = available.find((p) => p.id === selected);
  const name = (id: number) => data.find((p) => p.id === id)?.name ?? 'Проект';
  async function change(project: number, assign: boolean) {
    const ok = await confirmModal({
      title: (assign ? 'Назначить проект' : 'Снять назначение') + ' «' + name(project) + '»?',
      description:
        'ID ' +
        project +
        ' · Экземпляр ' +
        instance.id +
        '. ' +
        (assign
          ? 'Проект в эксплуатации запустится на этом экземпляре при наличии prod-выпуска.'
          : 'Открытые мониторы проекта закроются.'),
      confirmLabel: assign ? 'Назначить' : 'Снять назначение',
      danger: !assign,
    });
    if (ok) save({ kind: 'project', id: instance.id, project, assign });
  }
  return (
    <section className={section}>
      <h3 className="font-semibold">Проекты · {instance.projects.length}</h3>
      {instance.projects.map((id) => (
        <div key={id} className={row}>
          <span>
            {name(id)} <span className="text-muted-foreground">· ID {id}</span>
          </span>
          <Button size="sm" onClick={() => void change(id, false)}>
            Снять назначение
          </Button>
        </div>
      ))}
      {error ? (
        <div role="alert">
          {error.message}{' '}
          <Button size="sm" onClick={() => void refetch()}>
            Повторить
          </Button>
        </div>
      ) : isPending ? (
        <p>Загрузка проектов…</p>
      ) : available.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <ProjectSelect
            projects={available}
            value={target?.id ?? null}
            labelOf={(p) => p.name + ' · ID ' + p.id}
            onChange={setSelected}
            className="max-w-sm"
          />
          <Button
            size="sm"
            variant="primary"
            disabled={!target}
            onClick={() => target && void change(target.id, true)}
          >
            Назначить проект
          </Button>
        </div>
      ) : (
        <p>Нет свободных проектов.</p>
      )}
      <p className="text-xs text-muted-foreground">
        Для назначения нужен prod-выпуск. Чтобы перенести проект, сначала снимите его с текущего
        экземпляра.
      </p>
    </section>
  );
}

export function RuntimeDetails({ instance: i, instances, edit, save }: Props) {
  const blocked = !!(i.projects.length || i.topics.length);
  async function remove(topic?: string) {
    if (
      !(await confirmModal({
        title: topic ? 'Снять топик «' + topic + '»?' : 'Удалить экземпляр «' + i.id + '»?',
        description: topic
          ? 'Изменится покрытие путей на экземпляре «' + i.id + '».'
          : 'Экземпляр будет удалён из реестра runtime.',
        danger: true,
        confirmLabel: topic ? 'Снять топик' : 'Удалить',
      }))
    )
      return;
    save(topic ? { kind: 'topic', id: i.id, name: topic } : { kind: 'delete', id: i.id });
  }
  return (
    <div className="max-w-4xl space-y-4 break-words text-sm">
      <section className={section}>
        <div className={row}>
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {i.id}
            <Badge tone={i.alive ? 'success' : 'warning'}>
              {i.alive ? 'На связи' : 'Нет связи'}
            </Badge>
          </h2>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => edit({ kind: 'edit', instance: i })}>
              Изменить
            </Button>
            <Button size="sm" variant="danger" disabled={blocked} onClick={() => void remove()}>
              Удалить
            </Button>
          </div>
        </div>
        {i.description && <p>{i.description}</p>}
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-muted-foreground">
          <span>{i.baseUrl}</span>
          <span>Роль БД · {i.dbRole}</span>
          <span>Последняя связь · {time(i.lastSeenAt)}</span>
        </div>
        {blocked && (
          <p className="text-xs text-muted-foreground">
            Для удаления сначала снимите назначения проектов и топиков.
          </p>
        )}
      </section>
      <Assignments instance={i} instances={instances} save={save} />
      <section className={section}>
        <div className={row}>
          <h3 className="font-semibold">Топики телеметрии · {i.topics.length}</h3>
          <Button size="sm" onClick={() => edit({ kind: 'topic', instance: i })}>
            Назначить топик
          </Button>
        </div>
        {i.topics.map((t) => (
          <div key={t.telemetryTopic} className="space-y-1 border-t pt-3">
            <div className={row}>
              <strong>{t.telemetryTopic}</strong>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => edit({ kind: 'topic', instance: i, topic: t })}>
                  Изменить топик
                </Button>
                <Button size="sm" onClick={() => void remove(t.telemetryTopic)}>
                  Снять топик
                </Button>
              </div>
            </div>
            <p>Префиксы · {t.pathPrefixes.join(', ')}</p>
            <p className="text-muted-foreground">
              Команды · {t.commandsTopic}　 Результаты · {t.resultsTopic}
            </p>
          </div>
        ))}
      </section>
      <section className={section}>
        <h3 className="font-semibold">Аренды командных топиков · {i.leases.length}</h3>
        {i.leases.map((l) => (
          <div key={l.commandsTopic} className="space-y-1">
            <p>
              {l.commandsTopic} · Эпоха {l.epoch}{' '}
              <Badge tone={l.valid ? 'success' : 'warning'}>
                {l.valid ? 'Действует' : 'Истекла'}
              </Badge>
            </p>
            <p className="text-muted-foreground">
              Получена {time(l.acquiredAt)} · Продлена {time(l.renewedAt)}
            </p>
            <p className="text-muted-foreground">
              Команды с {time(l.commandsFrom)} · Готовность {time(l.readyAt)}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}
