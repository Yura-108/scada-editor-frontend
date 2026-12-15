'use client';
import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { Field } from '@/shared/ui/field/Field';
import { Textarea } from '@/shared/ui/field/Textarea';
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
  document,
  save,
  close,
}: {
  title: string;
  document: TemplateDocument;
  save?: (value: unknown) => Promise<void>;
  close: () => void;
}) {
  const initial = JSON.stringify(document, null, 2);
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    if (!save) return;
    setError('');
    let value: unknown;
    try {
      value = JSON.parse(text);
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
      await save(value);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить шаблон');
    } finally {
      setBusy(false);
    }
  }
  async function dismiss() {
    if (busy) return;
    if (
      text !== initial &&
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
            <Button disabled={busy} onClick={() => void submit()}>
              {busy ? 'Сохранение…' : 'Сохранить'}
            </Button>
          )}
        </>
      }
    >
      <Field label="Документ шаблона JSON">
        <Textarea
          value={text}
          readOnly={!save || busy}
          spellCheck={false}
          className="h-[50vh] font-mono"
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </Modal>
  );
}
