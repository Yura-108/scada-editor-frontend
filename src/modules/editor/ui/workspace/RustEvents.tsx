import type { Component } from '@/shared/contracts/rust/Component';
import { editRustProperty } from '../../model/editRustProperty';
import { useState } from 'react';
import { toast } from 'sonner';
import type { GestureKind } from '@/shared/contracts/rust/GestureKind';
import type { UiAction } from '@/shared/contracts/rust/UiAction';
import { SCRIPT_MAX_CHARS } from '@/shared/contracts/rust/constants';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Select } from '@/shared/ui/field/Select';
import { Textarea } from '@/shared/ui/field/Textarea';
import { PickerSelect } from '@/shared/ui/field/PickerSelect';
import { useEditorStore } from '../../model/editorStore';
import { readGestureArgs } from '../../lib/rustGestureArgs';

type Props = { component: Component; id: string };
const kinds = {
  none: 'Без события',
  menu: 'Открыть меню',
  openScene: 'Перейти на схему',
  action: 'Вызвать действие',
  script: 'Скрипт клика',
};
const labels = { click: 'Щелчок', doubleClick: 'Двойной щелчок' };

function EventForm({ component, id, on, run }: Props & { on: GestureKind; run?: UiAction }) {
  const scenes = useEditorStore((s) => s.sceneList);
  const [kind, setKind] = useState<keyof typeof kinds>(run?.kind ?? 'none');
  const [action, setAction] = useState(run?.kind === 'action' ? run.action : '');
  const [scene, setScene] = useState(run?.kind === 'openScene' ? run.scene : '');
  const [code, setCode] = useState(run?.kind === 'script' ? run.code : '');
  const [args, setArgs] = useState(
    run && 'args' in run && run.args?.length ? JSON.stringify(run.args) : '',
  );
  const selected = component.actions.find((a) => a.key === action);
  function apply() {
    try {
      let next: UiAction | undefined;
      if (kind === 'menu') next = { kind };
      if (kind === 'script') next = { kind, code };
      if (kind === 'openScene') next = { kind, scene, args: readGestureArgs(args, 'openScene') };
      if (kind === 'action' && selected) {
        const values = readGestureArgs(args, selected);
        next =
          values.length || (run?.kind === 'action' && run.args)
            ? { kind, action, args: values }
            : { kind, action };
      }
      if (editRustProperty(id, { on, run: next })) toast.success('Событие применено к компоненту');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Проверьте параметры.');
    }
  }
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <Field label={labels[on]} size="sm">
        <Select
          className="w-full"
          value={kind}
          options={Object.entries(kinds).map(([value, label]) => ({ value, label }))}
          onValueChange={(v) => {
            setKind(v as keyof typeof kinds);
            setArgs('');
          }}
        />
      </Field>
      {kind === 'action' && (
        <>
          <PickerSelect
            aria-label="Действие компонента"
            className="w-full"
            placeholder="Выберите действие"
            items={component.actions.map((a) => ({ value: a.key, label: a.name }))}
            value={action || null}
            onValueChange={(v) => {
              setAction(v);
              setArgs('');
            }}
            emptyText="В компоненте нет действий"
          />
          {!component.actions.length && (
            <p className="text-xs text-muted-foreground">
              Сначала добавьте действие в документ компонента.
            </p>
          )}
          {selected?.args.map((arg) => (
            <p key={arg.name} className="text-xs">
              {arg.name} · {arg.valueType}
            </p>
          ))}
        </>
      )}
      {kind === 'openScene' && (
        <PickerSelect
          aria-label="Целевая схема"
          className="w-full"
          placeholder="Выберите схему"
          value={scene || null}
          onValueChange={(v) => {
            setScene(v);
            setArgs('');
          }}
          items={scenes.map((s) => ({ value: s.name, label: s.name }))}
          emptyText="Нет доступных схем"
        />
      )}
      {(kind === 'openScene' || (kind === 'action' && (selected?.args.length || args))) && (
        <Field size="sm" label="Параметры (JSON, необязательно)">
          <Input
            value={args}
            placeholder={
              kind === 'action' ? '[{"name":"n","value":1}]' : '[{"param":"line","value":"A"}]'
            }
            onChange={(e) => setArgs(e.target.value)}
          />
        </Field>
      )}
      {kind === 'script' && (
        <Field label="Код скрипта" size="sm">
          <Textarea
            className="font-mono text-xs"
            rows={5}
            maxLength={SCRIPT_MAX_CHARS}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
      )}
      <Button
        variant="primary"
        size="sm"
        disabled={
          (kind === 'none' && !run) ||
          (kind === 'script' && !code.trim()) ||
          (kind === 'action' && !selected) ||
          (kind === 'openScene' && !scene)
        }
        onClick={apply}
      >
        {kind === 'none' ? 'Убрать событие' : 'Применить событие'}
      </Button>
    </div>
  );
}

export function RustEvents({ component, id }: Props) {
  return (
    <>
      <p className="break-words text-sm font-medium">{component.name}</p>
      <p className="text-xs text-muted-foreground">
        События действуют на весь компонент. Примените каждое событие, затем сохраните схему.
        Редактор не запускает действия и скрипты.
      </p>
      {(['click', 'doubleClick'] as const).map((on) => {
        const run = component.gestures.find((g) => g.on === on)?.run;
        return (
          <EventForm
            key={on + JSON.stringify(run)}
            component={component}
            id={id}
            on={on}
            run={run}
          />
        );
      })}
    </>
  );
}
