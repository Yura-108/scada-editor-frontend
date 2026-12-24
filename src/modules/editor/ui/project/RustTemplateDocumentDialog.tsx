'use client';
import { DocumentNotice } from '@/shared/ui/DocumentNotice';
import type { EditorServerFrame } from '@/shared/contracts/rust/EditorServerFrame';
import { GroupField } from './RustTemplateGroupDialog';
import { groupError } from '../../lib/rustTemplateGroups';
import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { RustDocumentFields, useRustDocument } from '../header/RustDocumentFields';

import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { MODEL_FORMAT_VERSION } from '@/shared/contracts/rust/constants';
import type { TemplateDocument } from '@/shared/contracts/rust/TemplateDocument';

export const blankTemplate: TemplateDocument = {
  v: MODEL_FORMAT_VERSION,
  name: 'Новый шаблон',
  params: [],
  root: {
    key: 'root',
    name: 'Корень',
    place: { x: 0, y: 0, w: 100, h: 100 },
    properties: [],
    internalTags: [],
    links: [],
    actions: [],
    reactions: [],
    bindings: [],
    gestures: [],
    drawing: [],
    frames: [],
    children: [],
  },
};
export function RustTemplateDocumentDialog({
  title,
  notice,
  reload,
  parentBusy,
  parentError,
  groups,
  document,
  save,
  close,
}: {
  title: string;
  notice?: EditorServerFrame;
  reload?: () => void;
  parentBusy?: boolean;
  parentError?: string;
  groups?: string[];
  document: TemplateDocument;
  save?: (value: unknown, group?: string) => Promise<void>;
  close: () => void;
}) {
  const [group, setGroup] = useState('');
  const invalid = group ? groupError(group) : undefined;
  const initial = JSON.stringify(document, null, 2);
  const draft = useRustDocument(initial);
  const [pending, setBusy] = useState(false);
  const busy = pending || !!parentBusy;
  const blocked = notice?.type === 'gone';
  const [error, setError] = useState('');
  async function submit() {
    if (blocked || !save || invalid) return;
    setError('');
    let value: unknown;
    try {
      value = JSON.parse(draft.text());
    } catch {
      setError('Исправьте синтаксис JSON.');
      return;
    }
    if (
      !value ||
      typeof value !== 'object' ||
      !('v' in value) ||
      value.v !== MODEL_FORMAT_VERSION
    ) {
      setError(`Укажите версию формата v = ${MODEL_FORMAT_VERSION}`);
      return;
    }
    setBusy(true);
    try {
      if (!(await draft.confirmSave())) return;
      await save(value, group || undefined);
      close();
    } catch (cause) {
      setError(
        cause instanceof Error ? draft.errorLabel(cause.message) : 'Не удалось сохранить шаблон',
      );
    } finally {
      setBusy(false);
    }
  }
  async function dismiss() {
    if (busy) return;
    if (
      (draft.dirty || group) &&
      !(await confirmModal({
        title: 'Закрыть без сохранения?',
        confirmLabel: 'Закрыть',
        danger: true,
      }))
    )
      return;
    close();
  }
  return (
    <Modal
      open
      title={title}
      onClose={() => void dismiss()}
      closeOnOverlay={false}
      size="xl"
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={() => void dismiss()}>
            {save ? 'Отмена' : 'Закрыть'}
          </Button>
          {save && (
            <Button disabled={blocked || busy || !!invalid} onClick={() => void submit()}>
              {busy ? 'Сохранение…' : 'Сохранить'}
            </Button>
          )}
        </>
      }
    >
      {parentError && <p role="alert">{parentError}</p>}
      <DocumentNotice frame={notice} dirty={draft.dirty} reload={reload} disabled={busy} />
      {groups && (
        <div className="mb-3">
          <GroupField
            groups={groups}
            value={group}
            change={setGroup}
            error={invalid}
            disabled={busy}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Оставьте поле пустым для создания без группы.
          </p>
        </div>
      )}
      <RustDocumentFields draft={draft} label="Документ шаблона JSON" readOnly={!save || busy} />
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </Modal>
  );
}
