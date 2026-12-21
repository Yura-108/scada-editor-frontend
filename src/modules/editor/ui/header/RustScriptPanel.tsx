'use client';
import { useEffect, useRef, useMemo, useState } from 'react';
import CodeMirror, { EditorView } from '@uiw/react-codemirror';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { closeCompletion, completeFromList } from '@codemirror/autocomplete';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/field/Field';
import { Select } from '@/shared/ui/field/Select';
import { api, readScripts, type Kind } from '../../lib/rustScripts';
import { checkRustScript } from '../../lib/rustScriptCheck';

const hints: Record<Kind, string> = {
  action: 'Аргументы доступны через args. Запись проверяет сервер.',
  reaction: 'Запись разрешена только в объявленные пути реакции.',
  formula: 'Верните значение через return. Пути должны быть постоянными.',
  click: 'Имена действий укажите в кавычках. Меню задайте массивом прямо в showMenu.',
  binding: 'Для смены кадра вызовите setState с именем кадра.',
};
function pathHint(kind: Kind) {
  if (kind === 'click' || kind === 'binding')
    return "Браузер · Только чтение по постоянным путям, например self.V11.ST или project['CIP.V101'].ST.";
  if (kind === 'formula') return "Сервер · Только чтение. Допустимы self.V11.ST и self['V11'].ST.";
  return "Сервер · Доступны self.V11.ST, self['V11'].ST и вычисляемые пути.";
}
function extensionsFor(kind: Kind) {
  return [
    javascript(),
    javascriptLanguage.data.of({
      autocomplete: completeFromList(
        api[kind].map((label) => ({
          label,
          type: 'variable',
          info: label === 'self' || label === 'project' ? pathHint(kind) : undefined,
        })),
      ),
    }),
    EditorView.contentAttributes.of({ 'aria-label': 'Код скрипта' }),
  ];
}

type Props = {
  text: string;
  changes: ReadonlyMap<number, string>;
  edit: (index: number, code: string, original: string) => void;
  readOnly: boolean;
};
export default function RustScriptPanel({ text, changes, edit, readOnly }: Props) {
  const editor = useRef<EditorView | null>(null);
  useEffect(() => {
    // Radix слушает Escape на document до обработчиков CodeMirror.
    function closeHints(event: KeyboardEvent) {
      const view = editor.current;
      if (event.key === 'Escape' && view?.hasFocus && closeCompletion(view)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener('keydown', closeHints, true);
    return () => window.removeEventListener('keydown', closeHints, true);
  }, []);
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
  const extensions = useMemo(() => (kind ? extensionsFor(kind) : []), [kind]);
  const code = changes.get(index) ?? script?.code ?? '';
  const issues = useMemo(() => (script ? checkRustScript(script, code) : []), [script, code]);
  if (!scripts)
    return <p role="alert">Проверьте синтаксис и структуру документа на вкладке JSON.</p>;
  if (!script || !kind)
    return (
      <p className="py-5 text-sm">
        В документе пока нет скриптов. Добавьте действие, формулу или другой скрипт в JSON. Скрипты
        экземпляров редактируются в библиотеке шаблонов.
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
      <div className="space-y-1">
        <p>{hints[kind]}</p>
        <p className="text-xs text-muted-foreground">{pathHint(kind)}</p>
        <p className="font-mono text-xs text-primary">{api[kind].join(' · ')}</p>
      </div>
      <CodeMirror
        onCreateEditor={(view) => {
          editor.current = view;
        }}
        key={index}
        value={code}
        theme="dark"
        height="28vh"
        readOnly={readOnly}
        extensions={extensions}
        onChange={(value) => {
          if (!readOnly) {
            setResults(null);
            edit(index, value, script.code);
          }
        }}
      />
      <div role="status" className="max-h-24 overflow-auto">
        {issues.length ? (
          issues.map((issue, i) => (
            <p key={i} className={issue.warning ? 'text-warning' : 'text-destructive'}>
              {issue.warning ? 'Предупреждение' : 'Ошибка'}, строка {issue.line} — {issue.message}
            </p>
          ))
        ) : (
          <p>Локальная проверка не нашла замечаний.</p>
        )}
      </div>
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
