'use client';
import type { ComponentProps } from 'react';
import { DocumentNotice } from '@/shared/ui/DocumentNotice';
import { useCurrentProjectGrant, ReadOnlyBanner } from '@/core/access';
import { ProjectSelect, ProjectPlaceholder } from '@/core/project';
import { PageFrame } from '@/shared/ui/page/PageFrame';
import { PageHeader } from '@/shared/ui/page/PageHeader';
import { Button } from '@/shared/ui/Button';
import { Spinner } from '@/shared/ui/Spinner';
import { Banner } from '@/shared/ui/Banner';
import type { DataPage } from './DataPage';
import { useRustTable } from '../model/useRustTable';
import { RustTableHistory } from './RustTableHistory';
import { RustTableGrid } from './RustTableGrid';

export function RustDataPage({
  project,
  projectList,
  onSelectProject,
  listLoaded,
  unavailable,
}: ComponentProps<typeof DataPage>) {
  const { edit } = useCurrentProjectGrant();
  const {
    notice,
    blocked,
    restored,
    list,
    editor,
    error,
    busy,
    open,
    save,
    refresh,
    discard,
    change,
    remove,
  } = useRustTable(project?.id, edit);
  async function select(id: number) {
    if (id !== project?.id && (await discard()))
      onSelectProject(projectList.find((p) => p.id === id) ?? null);
  }
  return (
    <PageFrame>
      <PageHeader
        title="Данные проекта"
        actions={
          project && (
            <>
              <Button size="sm" disabled={busy} onClick={() => void refresh()}>
                Обновить
              </Button>
              {edit && (
                <Button
                  size="sm"
                  disabled={blocked || busy || !editor?.dirty}
                  variant="primary"
                  onClick={() => void save()}
                >
                  Сохранить
                </Button>
              )}
            </>
          )
        }
      >
        <ProjectSelect
          projects={projectList}
          value={project?.id}
          onChange={(id) => void select(id)}
        />
      </PageHeader>
      <DocumentNotice frame={notice} reload={() => void refresh()} disabled={busy} />
      {project && !edit && <ReadOnlyBanner projectName={project.name} />}
      {(error || list.error) && (
        <Banner tone="destructive" layout="bar">
          <span role="alert" className="whitespace-pre-wrap">
            {error || list.error?.message}
          </span>
        </Banner>
      )}
      {!project ? (
        <ProjectPlaceholder
          listLoaded={listLoaded}
          projectCount={projectList.length}
          unavailable={unavailable}
        />
      ) : list.isLoading ? (
        <Spinner label="Загрузка таблиц…" fill />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-auto md:grid-cols-[15rem_minmax(0,1fr)]">
          <aside className="space-y-2 border-r bg-card p-4 md:overflow-auto">
            <h2 className="font-semibold">Таблицы</h2>
            {edit && (
              <Button size="sm" className="w-full" disabled={busy} onClick={() => void open(null)}>
                Новая таблица
              </Button>
            )}
            {list.data?.map((item) => (
              <Button
                key={item.id}
                variant={item.id === editor?.id ? 'secondary' : 'ghost'}
                className="w-full justify-between"
                disabled={busy}
                onClick={() => void open(item.id)}
              >
                <span className="truncate">{item.name}</span>
                <span className="text-muted-foreground">v{item.versionNo}</span>
              </Button>
            ))}
            {list.data?.length === 0 && (
              <p className="text-sm text-muted-foreground">Таблиц пока нет</p>
            )}
          </aside>
          <section className="min-w-0 space-y-5 p-5 md:overflow-auto" aria-busy={busy}>
            <p className="text-sm text-muted-foreground">
              Таблицы доступны скриптам через data(). Изменения попадут в эксплуатацию с выпуском
              проекта.
            </p>
            {editor ? (
              <>
                <div className="flex flex-wrap items-center gap-4">
                  <h2 className="font-semibold">
                    {editor.id ? `Версия ${editor.version}` : 'Новая таблица'}
                    {editor.dirty && ' · Не сохранено'}
                  </h2>
                  {editor.id && (
                    <RustTableHistory
                      key={editor.id}
                      project={project.id}
                      id={editor.id}
                      current={editor.version}
                      name={editor.draft.name}
                      edit={edit}
                      disabled={blocked || busy || editor.dirty}
                      restored={restored}
                    />
                  )}
                  {edit && editor.id && (
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={blocked || busy || editor.dirty}
                      onClick={() => void remove()}
                    >
                      Удалить таблицу
                    </Button>
                  )}
                </div>
                <RustTableGrid
                  key={editor.id + '-' + editor.version}
                  draft={editor.draft}
                  change={change}
                  locked={blocked || busy || !edit}
                />
              </>
            ) : (
              <p>{busy ? 'Загрузка…' : 'Выберите таблицу' + (edit ? ' или создайте новую' : '')}</p>
            )}
          </section>
        </div>
      )}
    </PageFrame>
  );
}
