'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, RefreshCw, Server } from 'lucide-react';
import { toast } from 'sonner';
import { PageFrame } from '@/shared/ui/page/PageFrame';
import { PageHeader } from '@/shared/ui/page/PageHeader';
import { Button } from '@/shared/ui/Button';
import { Spinner } from '@/shared/ui/Spinner';
import { cn } from '@/shared/lib/cn';
import { applyChange, CoverageError, listInstances } from '../api/instances';
import { RuntimeForm, type Editor } from './RuntimeForm';
import { RuntimeDetails } from './RuntimeDetails';

export function RuntimeAdmin() {
  const [id, select] = useState<string>();
  const [editor, setEditor] = useState<Editor>();
  const registry = useQuery({ queryKey: ['runtime-instances'], queryFn: listInstances, gcTime: 0 });
  const instances = registry.data ?? [];
  const current = instances.find((i) => i.id === id) ?? instances[0];
  const change = useMutation({
    mutationFn: applyChange,
    onSuccess: async (_, action) => {
      if (action.kind === 'create') select(action.data.id);
      setEditor(undefined);
      toast.success('Изменения сохранены');
      await registry.refetch();
    },
  });
  const busy = registry.isFetching || change.isPending;
  function edit(next?: Editor) {
    change.reset();
    setEditor(next);
  }
  const error = registry.error ?? change.error;
  return (
    <PageFrame>
      <PageHeader
        title="Экземпляры runtime"
        icon={Server}
        alwaysShowTitle
        actions={
          <>
            <Button
              size="sm"
              disabled={busy || !!editor}
              onClick={() => {
                change.reset();
                void registry.refetch();
              }}
            >
              <RefreshCw size={14} />
              Обновить
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={busy || !!editor || !!registry.error}
              onClick={() => edit({ kind: 'create' })}
            >
              <Plus size={14} />
              Добавить экземпляр
            </Button>
          </>
        }
      >
        <Link href="/admin" className="text-sm text-primary hover:underline">
          Администрирование
        </Link>
      </PageHeader>
      <div className="grid min-h-0 flex-1 grid-rows-[auto_1fr] md:grid-cols-[16rem_1fr] md:grid-rows-1">
        <aside
          className="max-h-44 overflow-y-auto border-r bg-card p-3 md:max-h-none"
          aria-label="Экземпляры"
        >
          <p className="mb-3 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Экземпляры · {instances.length}
          </p>
          {instances.map((i) => (
            <button
              type="button"
              key={i.id}
              disabled={busy || !!editor}
              aria-pressed={i === current && !editor}
              onClick={() => {
                change.reset();
                select(i.id);
              }}
              className={cn(
                'block w-full break-words rounded-md px-3 py-2 text-left text-sm hover:bg-accent',
                current === i && 'bg-accent',
              )}
            >
              <span className="font-medium">{i.id}</span>
              <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                <span
                  aria-hidden
                  className={cn('size-2 rounded-full', i.alive ? 'bg-success' : 'bg-warning')}
                />
                {i.alive ? 'На связи' : 'Нет связи'} · Проектов {i.projects.length}
              </span>
            </button>
          ))}
        </aside>
        <div className="min-w-0 overflow-y-auto bg-muted/30 p-5">
          {error && (
            <div
              role="alert"
              className="mb-4 max-w-4xl rounded-lg border border-destructive p-3 text-sm text-destructive"
            >
              <p>{error.message}</p>
              {error instanceof CoverageError && (
                <ul className="mt-2 max-h-40 list-inside list-disc overflow-y-auto break-all">
                  {error.paths.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {registry.isPending ? (
            <Spinner label="Загрузка реестра…" />
          ) : (
            !registry.error && (
              <fieldset disabled={busy} className="min-w-0">
                {editor ? (
                  <RuntimeForm editor={editor} save={change.mutate} cancel={() => edit()} />
                ) : current ? (
                  <RuntimeDetails
                    key={current.id}
                    instance={current}
                    instances={instances}
                    edit={edit}
                    save={change.mutate}
                  />
                ) : (
                  <p>В реестре пока нет экземпляров. Нажмите «Добавить экземпляр».</p>
                )}
              </fieldset>
            )
          )}
        </div>
      </div>
    </PageFrame>
  );
}
