import { DocumentNotice, useDocumentNotice } from '@/shared/ui/DocumentNotice';
import { documentGone } from '@/shared/api/editorWatch';
import type { VersionList } from '@/shared/contracts/rust/VersionList';
import { useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentProjectGrant } from '@/core/access';
import { Button } from '@/shared/ui/Button';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { formatVersionTime } from '../versions/formatVersion';
import { RustTemplateUpgradeDialog } from './RustProjectTemplateDialogs';
import { RustTemplateDocumentDialog } from './RustTemplateDocumentDialog';
import {
  deleteRustTemplate,
  fetchRustTemplate,
  fetchRustTemplateAt,
  fetchRustTemplateVersion,
  fetchRustTemplateVersions,
  restoreRustTemplate,
  saveRustTemplate,
  rustTemplateListKey as listKey,
} from '../../api/rustTemplates';
import type { TemplateDocument } from '@/shared/contracts/rust/TemplateDocument';
import type { VersionContent } from '@/shared/contracts/rust/VersionContent';

const documentKey = (id: number) => [...listKey, 'document', id];
const versionsKey = (id: number) => [...listKey, 'versions', id];

function useTemplateQueries(id: number) {
  const current = useQuery({
    queryKey: documentKey(id),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: () => fetchRustTemplate(id),
  });
  const versions = useInfiniteQuery({
    queryKey: versionsKey(id),
    queryFn: ({ pageParam }) => fetchRustTemplateVersions(id, pageParam ?? undefined),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextBeforeVersion,
  });
  return { current, versions };
}

export function TemplateDetails({
  id,
  canWrite,
  onDeleted,
}: {
  id: number;
  canWrite: boolean;
  onDeleted: () => void;
}) {
  const client = useQueryClient();
  const canUpgrade = useCurrentProjectGrant().edit;
  const { current, versions } = useTemplateQueries(id);
  const [snapshot, setSnapshot] = useState<VersionContent<TemplateDocument>>();
  const [showDocument, setShowDocument] = useState(false);
  const [upgrade, setUpgrade] = useState(false);
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const notice = useDocumentNotice('template', id, current.data?.version.versionNo, busy);
  const blocked = notice?.type === 'gone';
  async function reload() {
    await perform(async () => {
      await current.refetch({ throwOnError: true });
      setSnapshot(undefined);
      setShowDocument(false);
      void versions.refetch();
    });
  }
  const shown = snapshot ?? current.data;
  const version = shown?.version.versionNo;
  const refresh = () => client.invalidateQueries({ queryKey: listKey });
  async function perform(task: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось выполнить операцию');
    } finally {
      setBusy(false);
    }
  }
  function preview(load: () => Promise<VersionContent<TemplateDocument>>) {
    return perform(async () => {
      setSnapshot(await load());
    });
  }
  async function remove() {
    if (
      !current.data ||
      !(await confirmModal({
        title: 'Удалить шаблон?',
        description: current.data.document.name,
        confirmLabel: 'Удалить',
        danger: true,
      }))
    )
      return;
    await perform(async () => {
      if (documentGone('template', id)) return;
      await deleteRustTemplate(id, current.data.version.versionNo);
      onDeleted();
      void refresh();
    });
  }
  async function restore() {
    if (
      version == null ||
      !(await confirmModal({
        title: `Восстановить версию ${version}?`,
        description: 'В библиотеке появится новая версия шаблона.',
        confirmLabel: 'Восстановить',
      }))
    )
      return;
    await perform(async () => {
      if (documentGone('template', id)) return;
      client.setQueryData(documentKey(id), await restoreRustTemplate(id, version));
      setSnapshot(undefined);
      await refresh();
    });
  }
  const validTime = Number.isFinite(Date.parse(time));
  return (
    <div className="min-w-0 space-y-3">
      {!showDocument && (
        <DocumentNotice frame={notice} reload={() => void reload()} disabled={busy} />
      )}
      {current.isPending && <p role="status">Загрузка документа…</p>}
      <h3 className="font-medium">{shown?.document.name}</h3>
      {version !== undefined && (
        <p className="text-sm text-muted-foreground">
          {snapshot ? 'Просмотр версии' : 'Текущая версия'} {version}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {shown && (
          <Button size="sm" disabled={busy} onClick={() => setShowDocument(true)}>
            {canWrite && !snapshot ? 'Редактировать JSON' : 'Открыть JSON'}
          </Button>
        )}
        {snapshot && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setSnapshot(undefined)}
          >
            Текущая версия
          </Button>
        )}
        {snapshot && canWrite && !blocked && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void restore()}>
            Восстановить
          </Button>
        )}
        {shown && canUpgrade && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setUpgrade(true)}>
            Обновить экземпляры
          </Button>
        )}
        {!snapshot && current.data && canWrite && !blocked && (
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            disabled={busy}
            onClick={() => void remove()}
          >
            Удалить
          </Button>
        )}
      </div>
      <div className="flex items-end gap-2">
        <Field label="Версия на дату">
          <Input
            type="datetime-local"
            value={time}
            onChange={(event) => setTime(event.target.value)}
          />
        </Field>
        <Button
          size="sm"
          variant="secondary"
          disabled={!validTime || busy}
          onClick={() => void preview(() => fetchRustTemplateAt(id, new Date(time).toISOString()))}
        >
          Открыть
        </Button>
      </div>
      <TemplateVersions
        versions={versions}
        busy={busy}
        select={(number) => void preview(() => fetchRustTemplateVersion(id, number))}
      />
      {(error || current.error || versions.error) && (
        <p className="text-sm text-destructive" role="alert">
          {error || current.error?.message || versions.error?.message}
        </p>
      )}
      {showDocument && shown && (
        <RustTemplateDocumentDialog
          title={`Шаблон · версия ${shown.version.versionNo}`}
          document={shown.document}
          notice={notice}
          reload={reload}
          parentBusy={busy}
          parentError={error}
          close={() => setShowDocument(false)}
          save={
            canWrite && !snapshot
              ? async (value) => {
                  if (documentGone('template', id)) throw new Error('Сохранение недоступно');
                  setBusy(true);
                  try {
                    const saved = await saveRustTemplate(id, value, shown.version.versionNo);
                    client.setQueryData(documentKey(id), saved);
                    await refresh();
                  } finally {
                    setBusy(false);
                  }
                }
              : undefined
          }
        />
      )}
      {upgrade && version !== undefined && (
        <RustTemplateUpgradeDialog
          templateId={id}
          version={version}
          close={() => setUpgrade(false)}
        />
      )}
    </div>
  );
}

function TemplateVersions({
  versions,
  busy,
  select,
}: {
  versions: {
    data?: { pages: VersionList[] };
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => Promise<unknown>;
  };
  busy: boolean;
  select: (number: number) => void;
}) {
  return (
    <>
      <h4 className="text-sm font-medium">История версий</h4>
      <ul className="max-h-56 space-y-1 overflow-y-auto">
        {versions.data?.pages
          .flatMap((page) => page.items)
          .map((row) => (
            <li key={row.versionNo} className="flex items-center justify-between gap-2 text-sm">
              <span>
                № {row.versionNo} · {formatVersionTime(row.createdAt)}
                {row.author ? ` · ${row.author}` : ''}
                {row.restoredFrom != null ? ` · из версии ${row.restoredFrom}` : ''}
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                aria-label={`Выбрать версию ${row.versionNo}`}
                onClick={() => select(row.versionNo)}
              >
                Выбрать
              </Button>
            </li>
          ))}
      </ul>
      {versions.hasNextPage && (
        <Button
          size="sm"
          variant="secondary"
          disabled={versions.isFetchingNextPage}
          onClick={() => void versions.fetchNextPage()}
        >
          Показать ещё
        </Button>
      )}
    </>
  );
}
