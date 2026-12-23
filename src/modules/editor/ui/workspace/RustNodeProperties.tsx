import { useState } from 'react';
import { templateParams, type DiagramElement } from '@/core/scene';
import { LEVEL_MIN, LEVEL_MAX, VALUE_MAX_CHARS } from '@/shared/contracts/rust/constants';
import type { Value } from '@/shared/contracts/rust/Value';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { PickerSelect } from '@/shared/ui/field/PickerSelect';
import { Select } from '@/shared/ui/field/Select';
import { Button } from '@/shared/ui/Button';
import { editRustNode } from '../../model/rustNodes';
import { useEditorStore } from '../../model/editorStore';

type Props = { node: DiagramElement };
function Address({ node }: Props) {
  const data = (node.rustInstance ?? node.rustDrawing)!;
  const [label, setLabel] = useState(node.rustInstance?.label ?? node.rustDrawing?.name ?? '');
  const device = data.device;
  const [kind, setKind] = useState(
    !device ? 'inherit' : 'absolute' in device ? 'absolute' : 'relative',
  );
  const [path, setPath] = useState(
    !device ? '' : 'absolute' in device ? device.absolute : device.relative,
  );
  return (
    <>
      <Field size="sm" label={node.rustInstance ? 'Подпись' : 'Имя компонента'}>
        <Input size="sm" value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field size="sm" label="Устройство">
        <Select
          className="w-full"
          size="sm"
          value={kind}
          onValueChange={setKind}
          options={[
            { value: 'inherit', label: 'Наследовать' },
            { value: 'relative', label: 'От родителя' },
            { value: 'absolute', label: 'Полный путь' },
          ]}
        />
      </Field>
      {kind !== 'inherit' && (
        <Field size="sm" label="Путь устройства">
          <Input size="sm" value={path} onChange={(e) => setPath(e.target.value)} />
        </Field>
      )}
      <Button
        size="sm"
        disabled={(kind !== 'inherit' && !path.trim()) || (!!node.rustDrawing && !label.trim())}
        onClick={() =>
          editRustNode(node.key, {
            label,
            device:
              kind === 'inherit'
                ? null
                : kind === 'relative'
                  ? { relative: path.trim() }
                  : { absolute: path.trim() },
          })
        }
      >
        Применить имя и устройство
      </Button>
    </>
  );
}
function Parameter({
  node,
  field,
}: {
  node: DiagramElement;
  field: ReturnType<typeof templateParams>[number];
}) {
  const instance = node.rustInstance!;
  const { name, label, type } = field;
  const current = instance.args.find((a) => a.param === name);
  const [raw, setRaw] = useState(String(current?.value ?? field.value ?? ''));
  const numeric = Number(raw);
  const invalid =
    type === 'string'
      ? raw.length > VALUE_MAX_CHARS
      : type === 'bool'
        ? false
        : !raw.trim() ||
          !Number.isFinite(numeric) ||
          (type !== 'float' && !Number.isSafeInteger(numeric)) ||
          (type === 'level' && (numeric < LEVEL_MIN || numeric > LEVEL_MAX));
  function change(value?: Value) {
    const args = instance.args.filter((a) => a.param !== name);
    if (value !== undefined) args.push({ param: name, value });
    editRustNode(node.key, { args });
  }
  return (
    <div className="space-y-2">
      <Field size="sm" label={label}>
        {type === 'bool' ? (
          <Select
            className="w-full"
            value={raw}
            onValueChange={setRaw}
            options={[
              { value: 'true', label: 'Да' },
              { value: 'false', label: 'Нет' },
            ]}
          />
        ) : (
          <Input
            size="sm"
            type={type === 'string' ? 'text' : 'number'}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
        )}
      </Field>
      <p className="text-xs text-muted-foreground">
        {current ? 'Задано у экземпляра' : 'Из шаблона'} ·{' '}
        {type === 'level' ? 'Уровень 1–10' : type}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={invalid}
          onClick={() =>
            change(type === 'string' ? raw : type === 'bool' ? raw === 'true' : numeric)
          }
        >
          Применить
        </Button>
        <Button size="sm" disabled={!current} onClick={() => change()}>
          Из шаблона
        </Button>
      </div>
    </div>
  );
}

export function RustNodeProperties({ node }: Props) {
  const elements = useEditorStore((s) => s.elements);
  const instance = node.rustInstance;
  const doc = node.rustTemplate?.document;
  const parents = elements.flatMap((e) =>
    e.rustDrawing && e.key !== node.key && !e.key.startsWith(node.key + '/components/')
      ? [{ value: e.rustDrawing.key, label: e.rustDrawing.name }]
      : [],
  );
  const parent = elements.find((e) => e.key === node.parentKey)?.rustDrawing;
  const data = (instance ?? node.rustDrawing)!;
  return (
    <>
      {doc && instance && (
        <p className="text-sm break-words font-medium">
          {doc.name} · версия {instance.template.version}
        </p>
      )}
      {parent && parents.length > 1 && (
        <Field label="Родитель (координаты от него)" size="sm">
          <PickerSelect
            aria-label="Родитель компонента"
            placeholder="Компонент"
            className="w-full"
            items={parents}
            value={parent.key}
            onValueChange={(parent) => editRustNode(node.key, { parent })}
          />
        </Field>
      )}
      {node.rustDrawing && (
        <Button
          size="sm"
          variant="primary"
          onClick={() =>
            useEditorStore.setState({
              rustParent: node.key,
              pendingPlacement: null,
              selectedIds: [],
            })
          }
        >
          Добавлять внутрь
        </Button>
      )}
      <Address key={JSON.stringify([node.label, data.device, instance?.label])} node={node} />
      {instance && doc && (
        <div className="space-y-3 border-t border-border pt-3">
          <p className="text-xs text-muted-foreground">
            Рисунок закреплён в шаблоне. Параметры меняются только у этого экземпляра.
          </p>
          {templateParams(doc).map((field) =>
            field.type && field.value !== undefined ? (
              <Parameter
                key={JSON.stringify([
                  field.name,
                  instance.args.find((a) => a.param === field.name),
                ])}
                node={node}
                field={field}
              />
            ) : (
              <p key={field.name} className="text-sm">
                Недоступен параметр «{field.label}»
              </p>
            ),
          )}
        </div>
      )}
    </>
  );
}
