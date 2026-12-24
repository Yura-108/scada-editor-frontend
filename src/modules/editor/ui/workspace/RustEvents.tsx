import type { Component } from '@/shared/contracts/rust/Component';
import { editGesture } from '../../lib/rustProperties';
import { editComponent } from '../../model/editRustProperty';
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
import type { Action } from '@/shared/contracts/rust/Action';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { actionArguments, readGestureArgs } from '../../lib/rustGestureArgs';

type Props = { component: Component; id: string };
const kinds = {
  none: 'Без события',
  menu: 'Открыть меню',
  openScene: 'Перейти на схему',
  action: 'Вызвать действие',
  script: 'Скрипт клика',
};
const labels = { click: 'Щелчок', doubleClick: 'Двойной щелчок' };

function ArgumentValues({
  action,
  values,
  change,
}: {
  action: Action;
  values: Map<string, string>;
  change: (next: Map<string, string>) => void;
}) {
  function set(name: string, value?: string) {
    const next = new Map(values);
    if (value === undefined) next.delete(name);
    else next.set(name, value);
    change(next);
  }
  return (
    <>
      <p className="text-xs text-muted-foreground">
        Неотмеченные значения запросит монитор у оператора.
      </p>
      {action.args.map((a) => {
        const name = a.label || a.name;
        const value = values.get(a.name);
        return (
          <div key={a.name} className="space-y-1">
            <Checkbox
              label={'Задать ' + name}
              checked={value !== undefined}
              onChange={(e) =>
                set(a.name, e.target.checked ? (a.valueType === 'bool' ? 'false' : '') : undefined)
              }
            />
            {value !== undefined && (
              <Field size="sm" label={name}>
                {a.valueType === 'bool' ? (
                  <Select
                    className="w-full"
                    value={value}
                    onValueChange={(v) => set(a.name, v)}
                    options={[
                      { value: 'true', label: 'Истина' },
                      { value: 'false', label: 'Ложь' },
                    ]}
                  />
                ) : (
                  <Input
                    value={value}
                    placeholder={
                      a.valueType === 'string' ? 'Строка' : (a.min ?? '−∞') + ' … ' + (a.max ?? '∞')
                    }
                    onChange={(e) => set(a.name, e.target.value)}
                  />
                )}
              </Field>
            )}
          </div>
        );
      })}
    </>
  );
}

function EventForm({ component, id, on, run }: Props & { on: GestureKind; run?: UiAction }) {
  const scenes = useEditorStore((s) => s.sceneList);
  const [kind, setKind] = useState<keyof typeof kinds>(run?.kind ?? 'none');
  const [action, setAction] = useState(run?.kind === 'action' ? run.action : '');
  const [scene, setScene] = useState(run?.kind === 'openScene' ? run.scene : '');
  const [code, setCode] = useState(run?.kind === 'script' ? run.code : '');
  const [values, setValues] = useState(
    () =>
      new Map(
        run?.kind === 'action' ? run.args?.map((a) => [a.name, String(a.value)] as const) : [],
      ),
  );
  const [args, setArgs] = useState(
    run?.kind === 'openScene' && run.args?.length ? JSON.stringify(run.args) : '',
  );
  const selected = component.actions.find((a) => a.key === action);
  function apply() {
    try {
      let next: UiAction | undefined;
      if (kind === 'menu') next = { kind };
      if (kind === 'script') next = { kind, code };
      if (kind === 'openScene') next = { kind, scene, args: readGestureArgs(args, 'openScene') };
      if (kind === 'action' && selected) {
        const params = actionArguments(selected, values);
        next =
          params.length || (run?.kind === 'action' && run.args)
            ? { kind, action, args: params }
            : { kind, action };
      }
      editComponent(id, component, (current) => editGesture(current, { on, run: next }));
      toast.success('Событие применено к компоненту');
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
              setValues(new Map());
              setArgs('');
            }}
            emptyText="В компоненте нет действий"
          />
          {!component.actions.length && (
            <p className="text-xs text-muted-foreground">
              Сначала добавьте действие в разделе скриптов компонента или корня схемы.
            </p>
          )}
          {!!selected?.args.length && (
            <ArgumentValues action={selected} values={values} change={setValues} />
          )}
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
      {kind === 'openScene' && (
        <Field size="sm" label="Параметры (JSON, необязательно)">
          <Input
            value={args}
            placeholder='[{"param":"line","value":"A"}]'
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
