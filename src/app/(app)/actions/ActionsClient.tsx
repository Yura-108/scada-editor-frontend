'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CircleAlert, RefreshCw } from 'lucide-react';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { PageFrame } from '@/shared/ui/page/PageFrame';
import { PageHeader } from '@/shared/ui/page/PageHeader';
import type { SectionHelp } from '@/shared/ui/page/PageHelp';
import { Spinner } from '@/shared/ui/Spinner';
import { journalFilterBar, JournalField, JournalPresets, toLocalInput } from '@/modules/logs';
import { useEditorStore } from '@/modules/editor';
import { ACTION_KIND_LABEL, type ActionKind } from '@/modules/monitor';
import { Input } from '@/shared/ui/field/Input';
import { Select } from '@/shared/ui/field/Select';
import { ActionsTable } from './ActionsTable';
import { linkedProjectId } from './linkedProjectId';
import { useActionPages } from './useActionPages';

function localTime(ts: number, rust: boolean) {
  const minute = toLocalInput(ts);
  return rust ? minute + new Date(ts).toISOString().slice(16, 23) : minute;
}

const ACTIONS_HELP = {
  title: 'Действия операторов',
  body: (
    <p>
      Здесь записываются действия операторов в мониторе. Выберите период и нужный проект, затем
      нажмите «Показать».
    </p>
  ),
  more: (
    <ul>
      <li>Уточните поиск по виду действия или точному логину оператора.</li>
      <li>
        В строке указано, что сделал оператор и чем закончилось действие, например запись значения
        тега или нажатие кнопки.
      </li>
      <li>Изменения настроек устройств и каналов ищите в разделе «Изменения базы каналов».</li>
    </ul>
  ),
} satisfies SectionHelp;

/**
 * Журнал действий оператора: нажатия в мониторе, управление процедурами рецептов и прямые
 * записи тегов из «Опций». Только чтение; фильтры применяются кнопкой, чтобы не слать запрос
 * на каждый символ имени пользователя.
 */
export default function ActionsClient({
  rust,
  linkedProject,
}: {
  rust: boolean;
  linkedProject?: string;
}) {
  const projectList = useEditorStore((s) => s.projectList);
  const loadProjectList = useEditorStore((s) => s.loadProjectList);
  useEffect(() => {
    void loadProjectList();
  }, [loadProjectList]);

  const projectName = useMemo(() => {
    const map = new Map(projectList.map((p) => [p.id, p.name] as const));
    return (id: number | null) => (id == null ? '—' : (map.get(id) ?? `#${id}`));
  }, [projectList]);

  // Черновик фильтра (поля формы) и применённый фильтр (по нему идут запросы).
  const [openedAt] = useState(() => Date.now());
  const [draftFrom, setDraftFrom] = useState(() => localTime(openedAt - 24 * 3600_000, rust));
  const [draftTo, setDraftTo] = useState(() => localTime(openedAt, rust));
  // После ручного выбора (включая сброс) ссылка больше не влияет на фильтр.
  const [selected, setProjectId] = useState<number | null>();
  const projectId = selected === undefined ? linkedProjectId(linkedProject, projectList) : selected;
  const [username, setUsername] = useState('');
  const [kind, setKind] = useState<ActionKind | ''>('');

  const { rows, loading, error, clear, applyFilter, more, hasMore, requested } = useActionPages(
    rust,
    openedAt,
  );
  function apply(override?: { from: string; to: string }) {
    applyFilter({
      from: new Date(override?.from ?? draftFrom).getTime(),
      to: new Date(override?.to ?? draftTo).getTime(),
      projectId,
      username,
      kind,
    });
  }
  function applyPreset(ms: number) {
    const now = Date.now();
    const range = { from: localTime(now - ms, rust), to: localTime(now, rust) };
    setDraftFrom(range.from);
    setDraftTo(range.to);
    apply(range);
  }
  const kinds = (Object.keys(ACTION_KIND_LABEL) as ActionKind[]).filter((k) =>
    rust ? k !== 'PROCEDURE' && k !== 'PROPERTY_WRITE' : k !== 'INTERNAL_WRITE',
  );
  return (
    <PageFrame>
      {/* Каркас — как у остальных разделов: заголовок и фильтры под шапкой, список прокручивается. */}
      <PageHeader
        title="Действия операторов"
        help={ACTIONS_HELP}
        helpSectionId="actions"
        description={
          rust
            ? 'Действия в мониторе и записи тегов выбранного проекта'
            : 'Нажатия операторов в мониторе, управление процедурами и ручные записи тегов'
        }
        alwaysShowTitle
      />
      <form
        className={journalFilterBar}
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <JournalField label="С">
          <Input
            size="sm"
            type="datetime-local"
            step={rust ? 'any' : undefined}
            value={draftFrom}
            onChange={(e) => setDraftFrom(e.target.value)}
          />
        </JournalField>
        <JournalField label="По">
          <Input
            size="sm"
            type="datetime-local"
            step={rust ? 'any' : undefined}
            value={draftTo}
            onChange={(e) => setDraftTo(e.target.value)}
          />
        </JournalField>
        <JournalField label="Проект">
          {/* При загрузке вариантов Radix может сбросить значение через скрытое поле формы. */}
          <Select
            key={linkedProjectId(linkedProject, projectList) ?? 'manual'}
            size="sm"
            className="w-44"
            value={projectId == null ? '' : String(projectId)}
            onValueChange={(v) => {
              if (rust && !projectList.length) return;
              if (rust) clear();
              setProjectId(v ? Number(v) : null);
            }}
            options={[
              { value: '', label: rust ? 'Выберите проект' : 'Все проекты' },
              ...projectList.map((p) => ({ value: String(p.id), label: p.name })),
            ]}
          />
        </JournalField>
        <JournalField label="Вид">
          <Select
            size="sm"
            className="w-44"
            value={kind}
            onValueChange={(v) => setKind(v as ActionKind | '')}
            options={[
              { value: '', label: 'Все' },
              ...kinds.map((k) => ({
                value: k,
                label: ACTION_KIND_LABEL[k],
              })),
            ]}
          />
        </JournalField>
        <JournalField label="Пользователь">
          <Input
            size="sm"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="точное имя"
            // Сравнивает сервер, и пока строго (`username = ?`): по части имени и без учёта
            // регистра не ищет (#9 п. 2, передано бэкенду).
            title="Логин целиком, с учётом регистра"
          />
        </JournalField>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={loading || (rust && projectId === null)}
        >
          {loading ? <Spinner /> : <RefreshCw size={14} />}
          Показать
        </Button>
        <JournalPresets onPick={applyPreset} />
      </form>

      {error && (
        <Banner layout="bar" tone="destructive" icon={CircleAlert}>
          {error}
        </Banner>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        <div className="max-w-6xl mx-auto space-y-4">
          {rust && !requested && !error ? (
            <p className="text-center text-sm text-foreground">
              {projectId === null
                ? 'Выберите проект и нажмите «Показать»'
                : 'Нажмите «Показать», чтобы загрузить журнал'}
            </p>
          ) : (
            <ActionsTable rows={rows} loading={loading || !!error} projectName={projectName} />
          )}

          {hasMore && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={loading}
                onClick={more}
                className="flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
              >
                {loading && <Spinner />}
                Показать ещё
              </button>
            </div>
          )}
        </div>
      </div>
    </PageFrame>
  );
}
