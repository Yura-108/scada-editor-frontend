import type { restoreTable } from '../api/rustTableHistory';
import { useRef, useState } from 'react';
import { useDocumentNotice } from '@/shared/ui/DocumentNotice';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { useBeforeUnloadWarning, useUnsavedGuard } from '@/shared/lib/unsavedGuard';
import { listTables, readTable, saveTable, deleteTable } from '../api/rustTables';
import { draftOf, emptyTable, toDocument, type Draft } from '../lib/rustTable';

interface Editor {
  id: number | null;
  version: number;
  draft: Draft;
  dirty: boolean;
}
export function useRustTable(projectId: number | undefined, edit: boolean) {
  const list = useQuery({
    queryKey: ['rust-data', projectId],
    queryFn: () => listTables(projectId!),
    enabled: !!projectId,
    retry: false,
  });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const notice = useDocumentNotice('dataTable', editor?.id, editor?.version, busy);
  const blocked = notice?.type === 'gone';
  const dirty = !!editor?.dirty;
  async function run(action: () => Promise<void>) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка работы с таблицей');
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function discard() {
    return (
      !pending.current &&
      (!dirty ||
        (await confirmModal({
          title: 'Отменить правки?',
          description: 'Несохранённые изменения таблицы пропадут.',
          confirmLabel: 'Продолжить',
          danger: true,
        })))
    );
  }
  async function open(id: number | null) {
    if (!projectId || !(await discard())) return;
    await run(async () => {
      if (id === null) {
        if (edit) setEditor({ id, version: 0, draft: draftOf(emptyTable()), dirty: true });
        return;
      }
      const data = await readTable(projectId, id);
      setEditor({
        id,
        version: data.version.versionNo,
        draft: draftOf(data.document),
        dirty: false,
      });
    });
  }
  async function refresh() {
    if (!(await discard())) return;
    await run(async () => {
      const result = await list.refetch({ throwOnError: true });
      if (!editor?.id || !result.data?.some((item) => item.id === editor.id)) {
        setEditor(null);
        return;
      }
      const data = await readTable(projectId!, editor.id);
      setEditor({
        ...editor,
        version: data.version.versionNo,
        draft: draftOf(data.document),
        dirty: false,
      });
    });
  }
  async function save() {
    if (blocked || !editor || !edit || !projectId || !dirty) return false;
    return run(async () => {
      const saved = await saveTable(projectId, editor.id, editor.version, toDocument(editor.draft));
      setEditor({
        id: saved.id,
        version: saved.version.versionNo,
        draft: draftOf(saved.document),
        dirty: false,
      });
      toast.success('Таблица сохранена');
      await list.refetch();
    });
  }
  async function remove() {
    if (blocked || !edit || !editor?.id || !projectId || dirty) return;
    const id = editor.id;
    if (
      !(await confirmModal({
        title: 'Удалить таблицу?',
        description: `Скрипты с обращением к «${editor.draft.name}» не пройдут проверку выпуска.`,
        confirmLabel: 'Удалить',
        danger: true,
      }))
    )
      return;
    await run(async () => {
      await deleteTable(projectId, id, editor.version);
      setEditor(null);
      await list.refetch();
    });
  }
  useBeforeUnloadWarning(dirty);
  useUnsavedGuard('data', { label: () => 'таблица данных', isDirty: () => dirty, save });
  function change(draft: Draft) {
    if (edit && editor && !busy) {
      setEditor({ ...editor, draft, dirty: true });
      setError('');
    }
  }
  function restored(result: Awaited<ReturnType<typeof restoreTable>>) {
    setEditor(result);
    setError('');
    void list.refetch();
    toast.success('Таблица восстановлена. Создана версия №' + result.version);
  }
  return {
    notice,
    blocked,
    restored,
    editor,
    list,
    error,
    busy,
    change,
    discard,
    save,
    open,
    remove,
    refresh,
  };
}
