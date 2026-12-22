'use client';
import { useId, useState } from 'react';
import dynamic from 'next/dynamic';
import { Tabs, tabPanelProps } from '@/shared/ui/Tabs';
import { Field } from '@/shared/ui/field/Field';
import { Textarea } from '@/shared/ui/field/Textarea';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import {
  applyScriptChanges,
  readScripts,
  scriptErrorLabel,
  type DocumentScript,
} from '../../lib/rustScripts';

const ScriptPanel = dynamic(() => import('./RustScriptPanel'), {
  ssr: false,
  loading: () => <p>Загрузка редактора…</p>,
});
export function useRustDocument(initial: string) {
  const [json, setJson] = useState(initial);
  const [changes, setChanges] = useState(new Map<number, string>());
  function edit(index: number, code: string, original: string) {
    setChanges((prev) => {
      const next = new Map(prev);
      if (code === original) next.delete(index);
      else next.set(index, code);
      return next;
    });
  }
  function text() {
    return applyScriptChanges(json, changes);
  }
  function scripts() {
    try {
      return readScripts(text()).scripts;
    } catch {
      return [] as DocumentScript[];
    } // Структуру произвольного JSON проверит сервер.
  }
  async function confirmSave() {
    const { firstSyntaxError } = await import('../../lib/rustScriptCheck');
    const problem = firstSyntaxError(scripts());
    return (
      !problem ||
      confirmModal({
        title: 'Сохранить с синтаксической ошибкой?',
        description: problem,
        confirmLabel: 'Всё равно сохранить',
        cancelLabel: 'Вернуться к правке',
      })
    );
  }
  function commit() {
    if (!changes.size) return;
    setJson(text());
    setChanges(new Map());
  }
  return {
    json,
    setJson,
    changes,
    edit,
    text,
    commit,
    confirmSave,
    errorLabel: (message: string) => scriptErrorLabel(message, scripts()),
    dirty: json !== initial || changes.size > 0,
  };
}

export function RustDocumentFields({
  draft,
  readOnly,
  label,
  compact = false,
}: {
  draft: ReturnType<typeof useRustDocument>;
  readOnly: boolean;
  label: string;
  compact?: boolean;
}) {
  const id = useId();
  const [mode, setMode] = useState<'json' | 'scripts'>('json');
  return (
    <div className="space-y-3">
      <Tabs
        id={id}
        aria-label="Редактор документа"
        items={[
          { value: 'json', label: 'JSON' },
          { value: 'scripts', label: 'Скрипты', dirty: draft.changes.size > 0 },
        ]}
        value={mode}
        onValueChange={(value) => {
          if (value === 'json') draft.commit();
          setMode(value);
        }}
      />
      <div {...tabPanelProps(id, mode)}>
        {mode === 'json' ? (
          <Field label={label}>
            <Textarea
              value={draft.json}
              onChange={(event) => draft.setJson(event.target.value)}
              readOnly={readOnly}
              spellCheck={false}
              className={compact ? 'h-40 font-mono' : 'h-[50vh] font-mono'}
            />
          </Field>
        ) : (
          <ScriptPanel
            text={draft.json}
            changes={draft.changes}
            edit={draft.edit}
            readOnly={readOnly}
          />
        )}
      </div>
    </div>
  );
}
