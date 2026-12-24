'use client';
import { useEffect, useRef, useMemo } from 'react';
import CodeMirror, { EditorView } from '@uiw/react-codemirror';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { closeCompletion, completeFromList } from '@codemirror/autocomplete';

import { api, type Kind, type DocumentScript } from '../../lib/rustScripts';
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

export function RustCodeEditor({
  script,
  code,
  readOnly,
  onChange,
}: {
  script: Pick<DocumentScript, 'kind' | 'actions' | 'writes'>;
  code: string;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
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

  const kind = script.kind;
  const extensions = useMemo(() => extensionsFor(kind), [kind]);
  const issues = useMemo(() => checkRustScript(script, code), [script, code]);
  return (
    <>
      <div className="space-y-1">
        <p>{hints[kind]}</p>
        <p className="text-xs text-muted-foreground">{pathHint(kind)}</p>
        <p className="font-mono text-xs text-primary">{api[kind].join(' · ')}</p>
      </div>
      <CodeMirror
        onCreateEditor={(view) => {
          editor.current = view;
        }}
        value={code}
        theme="dark"
        height="28vh"
        readOnly={readOnly}
        extensions={extensions}
        onChange={(value) => {
          if (!readOnly) {
            onChange(value);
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
    </>
  );
}
