'use client';
import { useSyncExternalStore, useCallback } from 'react';
import { editorWatch } from '@/shared/api/editorWatch';
import type { DocumentKind } from '@/shared/contracts/rust/DocumentKind';
import type { EditorServerFrame } from '@/shared/contracts/rust/EditorServerFrame';
import { confirmModal } from './dialog/confirmModal';
import { Button } from './Button';

// Пока PUT в пути, запоминаем версию в сокете и сравниваем после принятия ответа.
export function useDocumentNotice(
  kind: DocumentKind,
  id: number | null | undefined,
  version: number | null | undefined,
  busy = false,
) {
  const subscribe = useCallback(
    (notify: () => void) => (id ? editorWatch.watch({ kind, id }, notify) : () => {}),
    [kind, id],
  );
  const frame = useSyncExternalStore(
    subscribe,
    () => (id ? editorWatch.latest({ kind, id }) : undefined),
    () => undefined,
  );
  if (frame?.type === 'gone') return frame;
  if (!busy && frame && version != null && frame.version.versionNo > version) return frame;
}

export function DocumentNotice({
  frame,
  reload,
  dirty = false,
  disabled = false,
}: {
  frame?: EditorServerFrame;
  reload?: () => void;
  dirty?: boolean;
  disabled?: boolean;
}) {
  if (!frame) return null;
  const gone = frame.type === 'gone';
  const message = gone
    ? frame.reason === 'deleted'
      ? 'Документ удалён. Сохранение недоступно.'
      : 'Доступ к документу отозван. Сохранение недоступно.'
    : (frame.version.kind === 'autosave'
        ? 'Автосохранение'
        : frame.version.kind === 'system'
          ? 'Системное обновление'
          : frame.version.kind === 'restore'
            ? 'Восстановление'
            : 'Сохранение') +
      (frame.version.author ? ' · ' + frame.version.author : '') +
      ', версия ' +
      frame.version.versionNo;
  async function refresh() {
    if (
      dirty &&
      !(await confirmModal({
        title: 'Перезагрузить документ?',
        description: 'Несохранённые изменения будут потеряны.',
        confirmLabel: 'Перезагрузить',
        danger: true,
      }))
    )
      return;
    reload?.();
  }
  return (
    <div
      role={gone ? 'alert' : 'status'}
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm shadow-sm"
    >
      <span className="min-w-0 break-words">{message}</span>
      {!gone && reload && (
        <Button size="sm" disabled={disabled} onClick={() => void refresh()}>
          Перезагрузить
        </Button>
      )}
    </div>
  );
}
