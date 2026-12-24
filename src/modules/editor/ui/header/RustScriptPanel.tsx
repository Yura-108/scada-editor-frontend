'use client';
import { useState, useMemo } from 'react';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/field/Field';
import { Select } from '@/shared/ui/field/Select';
import { readScripts } from '../../lib/rustScripts';
import { checkRustScript } from '../../lib/rustScriptCheck';
import { RustCodeEditor } from './RustCodeEditor';
type Props = {
  text: string;
  changes: ReadonlyMap<number, string>;
  edit: (index: number, code: string, original: string) => void;
  readOnly: boolean;
};
export default function RustScriptPanel({ text, changes, edit, readOnly }: Props) {
  const scripts = useMemo(() => {
    try {
      return readScripts(text).scripts;
    } catch {
      return null;
    }
  }, [text]);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<{ index: number; message: string }[] | null>(null);
  const script = scripts?.[index];
  const kind = script?.kind;
  const code = changes.get(index) ?? script?.code ?? '';
  if (!scripts)
    return <p role="alert">Проверьте синтаксис и структуру документа на вкладке JSON.</p>;
  if (!script || !kind)
    return (
      <p className="py-5 text-sm">
        В документе пока нет скриптов. Для схемы откройте скрипты корня или компонента в правой
        панели. Скрипты экземпляров редактируются в библиотеке шаблонов.
      </p>
    );
  function checkAll() {
    if (!scripts) return;
    setResults(
      scripts.flatMap((item, i) => {
        const problems = checkRustScript(item, changes.get(i) ?? item.code);
        return problems.length
          ? [{ index: i, message: item.label + ' · замечаний ' + problems.length }]
          : [];
      }),
    );
  }
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-end gap-3">
        <Field label="Скрипт" className="min-w-0 flex-1">
          <Select
            className="w-full"
            value={String(index)}
            options={scripts.map((s, i) => ({
              value: String(i),
              label: (changes.has(i) ? '• ' : '') + s.label,
            }))}
            onValueChange={(v) => setIndex(Number(v))}
          />
        </Field>
        <Button variant="secondary" onClick={checkAll}>
          Проверить все ({scripts.length})
        </Button>
      </div>
      <RustCodeEditor
        key={index}
        script={script}
        code={code}
        readOnly={readOnly}
        onChange={(value) => {
          setResults(null);
          edit(index, value, script.code);
        }}
      />
      {results && (
        <div
          className="max-h-28 overflow-auto rounded-lg border border-border p-2"
          aria-live="polite"
        >
          {results.length
            ? results.map((r) => (
                <button
                  type="button"
                  className="block text-left text-primary hover:underline"
                  key={r.index}
                  onClick={() => setIndex(r.index)}
                >
                  {r.message}
                </button>
              ))
            : 'Все скрипты прошли локальную проверку.'}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Код не выполняется. Пути, права и типы значений дополнительно проверяет сервер при выпуске.
      </p>
    </div>
  );
}
