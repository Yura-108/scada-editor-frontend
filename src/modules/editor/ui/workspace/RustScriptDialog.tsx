import { RustEvents } from './RustEvents';
import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import type { Component } from '@/shared/contracts/rust/Component';
import { editComponent } from '../../model/editRustProperty';
import { RustCodeEditor } from '../header/RustCodeEditor';
import { RustScriptFields } from './RustScriptFields';
import { titles } from '../../lib/rustScripts';
import {
  changeScript,
  scriptFields,
  groups,
  lines,
  type ScriptFields,
} from '../../lib/rustComponentScripts';

export default function RustScriptDialog({
  component,
  id,
  disabled,
  title,
  close,
}: {
  component: Component;
  id: string;
  disabled: boolean;
  title: string;
  close: () => void;
}) {
  const [form, setForm] = useState<{ original: Component; data: ScriptFields; dirty: boolean }>();
  const [error, setError] = useState('');
  function start(data: ScriptFields) {
    setError('');
    setForm({ original: component, data, dirty: false });
  }
  function update(changes: Partial<ScriptFields>) {
    setForm((f) => f && { ...f, data: { ...f.data, ...changes }, dirty: true });
    setError('');
  }
  async function dismiss() {
    if (
      form?.dirty &&
      !(await confirmModal({
        title: 'Отменить правки скрипта?',
        confirmLabel: 'Отменить правки',
        danger: true,
      }))
    )
      return;
    if (form) setForm(undefined);
    else close();
    setError('');
  }
  async function apply(data: ScriptFields, remove = false) {
    if (
      remove &&
      !(await confirmModal({
        title: 'Удалить скрипт «' + data.name + '»?',
        danger: true,
        confirmLabel: 'Удалить',
      }))
    )
      return;
    try {
      editComponent(id, form?.original ?? component, (c) => changeScript(c, data, remove));
      setForm(undefined);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось изменить скрипт.');
    }
  }
  return (
    <Modal
      open
      onClose={() => void dismiss()}
      title={form ? titles[form.data.kind] : title}
      description={component.name + ' · Код в редакторе не выполняется'}
      size="xl"
      closeOnOverlay={false}
      footer={
        <>
          <Button onClick={() => void dismiss()}>{form ? 'Отмена' : 'Закрыть'}</Button>
          {form && (
            <Button
              variant="primary"
              disabled={!form.dirty || disabled}
              onClick={() => void apply(form.data)}
            >
              Применить к схеме
            </Button>
          )}
        </>
      }
    >
      <fieldset disabled={disabled} className="min-w-0 space-y-3 text-sm">
        {form ? (
          <>
            <RustScriptFields data={form.data} update={update} />
            <RustCodeEditor
              script={{
                kind: form.data.kind,
                writes: lines(form.data.writes),
                actions: component.actions,
              }}
              code={form.data.code}
              readOnly={disabled}
              onChange={(code) => update({ code })}
            />
          </>
        ) : (
          (['binding', 'action', 'reaction'] as const).map((kind) => {
            const list = component[groups[kind]];
            return (
              <section className="space-y-2 border-b border-border pb-3" key={kind}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium">
                    {{ binding: 'Привязки', action: 'Действия', reaction: 'Реакции' }[kind]} (
                    {list.length})
                  </h3>
                  <Button size="sm" variant="secondary" onClick={() => start(scriptFields(kind))}>
                    {
                      {
                        binding: 'Добавить привязку',
                        action: 'Добавить действие',
                        reaction: 'Добавить реакцию',
                      }[kind]
                    }
                  </Button>
                </div>
                {list.map((item) => (
                  <div
                    key={item.key}
                    className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-2"
                  >
                    <div className="min-w-0 flex-1 break-all">
                      <p className="font-medium">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {'enabled' in item
                          ? item.enabled
                            ? 'Включена'
                            : 'Выключена'
                          : 'level' in item
                            ? 'Уровень ' +
                              item.level +
                              (item.inMenu ? ' · В меню' : '') +
                              ' · Аргументов ' +
                              item.args.length
                            : item.trigger + ' → ' + item.writes.join(', ')}
                      </p>
                    </div>
                    <Button size="sm" onClick={() => start(scriptFields(kind, item))}>
                      Изменить
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void apply(scriptFields(kind, item), true)}
                    >
                      Удалить
                    </Button>
                  </div>
                ))}
              </section>
            );
          })
        )}
        {!form && (
          <details>
            <summary className="cursor-pointer font-medium">События компонента</summary>
            <div className="mt-3 space-y-3">
              <RustEvents component={component} id={id} />
            </div>
          </details>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </Modal>
  );
}
