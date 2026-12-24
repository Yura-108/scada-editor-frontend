'use client';

import { DocumentNotice, useDocumentNotice } from '@/shared/ui/DocumentNotice';
import { documentGone } from '@/shared/api/editorWatch';
import { useState } from 'react';
import { SaveConflictError, type SaveConflict } from '@/core/project';
import { RustConflictReview } from './RustConflictReview';
import { RustSettingsHistory } from './RustSettingsHistory';
import { RustAddressPrefix } from './RustAddressPrefix';
import { RustValidationError } from '../../lib/rustValidation';
import type { FieldError } from '@/shared/contracts/rust/FieldError';
import { RustDocumentIssues } from './RustDocumentIssues';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { ProjectDocument } from '@/shared/contracts/rust/ProjectDocument';
import { MODEL_FORMAT_VERSION } from '@/shared/contracts/rust/constants';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { RustDocumentFields, useRustDocument } from './RustDocumentFields';

export type DocumentEditor = {
  validation?: { warning: boolean; issues: FieldError[] };
  projectId?: number;
  sceneId?: number;
  reload: () => Promise<void>;
  history?: { allowed: () => boolean; onSaved?: () => void };
  title: string;
  document: SceneDocument | ProjectDocument;
  version: number;
  latest: () => Promise<{ document: unknown; version: number | null | undefined }>;
  save: (text: unknown, reviewedVersion?: number) => Promise<unknown>;
};

export function DocumentDialog({ editor, close }: { editor: DocumentEditor; close: () => void }) {
  const [validation, setValidation] = useState(editor.validation);
  const [history, setHistory] = useState(false);
  const settings = editor.projectId !== undefined;
  const initialPrefix = settings ? ((editor.document as ProjectDocument).addressPrefix ?? '') : '';
  const [prefix, setPrefix] = useState(initialPrefix);
  const [prefixError, setPrefixError] = useState('');
  const initial = JSON.stringify(
    settings ? { ...editor.document, addressPrefix: undefined } : editor.document,
    null,
    2,
  );
  const draft = useRustDocument(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<{ conflict: SaveConflict; reviewed?: number }>();
  const { conflict, reviewed } = review ?? {};
  const kind = settings ? 'projectSettings' : 'scene';
  const id = editor.projectId ?? editor.sceneId!;
  const notice = useDocumentNotice(kind, id, editor.version, saving);
  const blocked = notice?.type === 'gone';
  const changed = draft.dirty || prefix !== initialPrefix;
  async function submit() {
    setValidation(undefined);
    setError('');
    setPrefixError('');
    let document: unknown;
    try {
      document = JSON.parse(draft.text());
    } catch {
      setError('Исправьте синтаксис JSON.');
      return;
    }
    if (
      !document ||
      typeof document !== 'object' ||
      !('v' in document) ||
      document.v !== MODEL_FORMAT_VERSION
    ) {
      setError(`Укажите версию формата v = ${MODEL_FORMAT_VERSION}.`);
      return;
    }
    if (settings) {
      if ('addressPrefix' in document) {
        setPrefixError('Удалите addressPrefix из JSON и выберите ветку в списке выше.');
        return;
      }
      if (prefix) Object.assign(document, { addressPrefix: prefix });
    }
    if (
      reviewed &&
      !(await confirmModal({
        title: 'Сохранить ваш JSON поверх версии ' + reviewed + '?',
        description:
          'Правки из этой версии, которые вы не перенесли в свой документ, будут потеряны.',
        confirmLabel: 'Сохранить поверх',
        danger: true,
      }))
    )
      return;
    setSaving(true);
    try {
      if (!(await draft.confirmSave())) return;
      if (documentGone(kind, id)) return;
      await editor.save(document, reviewed);
      close();
    } catch (cause) {
      if (cause instanceof RustValidationError) {
        const prefixIssues = cause.issues.filter((i) => i.field === 'document.addressPrefix');
        if (settings) setPrefixError(prefixIssues.map((i) => i.message).join(' '));
        setValidation({
          warning: false,
          issues: cause.issues.filter((i) => !settings || i.field !== 'document.addressPrefix'),
        });
        return;
      }
      if (cause instanceof SaveConflictError) {
        setReview({ conflict: cause.conflict });
        return;
      }
      setError(
        cause instanceof Error ? draft.errorLabel(cause.message) : 'Не удалось сохранить документ',
      );
    } finally {
      setSaving(false);
    }
  }
  async function dismiss() {
    if (saving) return;
    if (
      changed &&
      !(await confirmModal({
        title: 'Закрыть без сохранения?',
        confirmLabel: 'Закрыть',
        danger: true,
      }))
    )
      return;
    close();
  }
  if (history && !blocked && editor.history && editor.projectId !== undefined)
    return (
      <RustSettingsHistory
        id={editor.projectId}
        current={editor.version}
        prefix={initialPrefix}
        {...editor.history}
        back={() => setHistory(false)}
        close={close}
      />
    );
  return (
    <Modal
      open
      onClose={() => void dismiss()}
      closeOnOverlay={false}
      title={editor.title}
      description={`Версия документа ${editor.version}`}
      size="xl"
      footer={
        <>
          {editor.history && (
            <Button
              variant="secondary"
              disabled={blocked || saving || changed}
              title={changed ? 'Сохраните изменения перед просмотром истории' : undefined}
              onClick={() => setHistory(true)}
            >
              История настроек
            </Button>
          )}
          <Button variant="secondary" disabled={saving} onClick={() => void dismiss()}>
            Отмена
          </Button>
          <Button disabled={blocked || saving || !changed} onClick={() => void submit()}>
            {saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </>
      }
    >
      <DocumentNotice
        frame={notice}
        dirty={changed}
        disabled={saving}
        reload={() => {
          setSaving(true);
          void editor.reload().finally(() => setSaving(false));
        }}
      />
      {editor.projectId !== undefined && (
        <RustAddressPrefix
          id={editor.projectId}
          value={prefix}
          onChange={(v) => {
            setPrefix(v);
            setPrefixError('');
          }}
          disabled={saving}
          error={prefixError}
        />
      )}
      {validation && validation.issues.length > 0 && (
        <RustDocumentIssues {...validation} draft={draft} saving={saving} />
      )}
      <RustDocumentFields
        draft={draft}
        label={settings ? 'Остальные настройки JSON' : 'Документ JSON'}
        readOnly={saving}
        compact={!!conflict || !!validation?.issues.length}
      />
      {conflict && (
        <RustConflictReview
          key={conflict.current_version}
          conflict={conflict}
          load={editor.latest}
          reviewed={reviewed}
          onReview={(version) =>
            setReview((current) =>
              current?.conflict === conflict ? { conflict, reviewed: version } : current,
            )
          }
          busy={saving}
        />
      )}
      {error && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
