import type { Component } from '@/shared/contracts/rust/Component';
import type { Shape } from '@/shared/contracts/rust/Shape';
import { editRustProperty } from '../../model/editRustProperty';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { useState } from 'react';
import { pickTag } from '@/core/devices';
import type { ValueType } from '@/shared/contracts/rust/ValueType';
import { Button } from '@/shared/ui/Button';
import { PickerSelect } from '@/shared/ui/field/PickerSelect';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Select } from '@/shared/ui/field/Select';
import { acceptsValue, hasCaption, hasValue, initialProps } from '../../lib/rustProperties';

const types = { int: 'Целое', float: 'Вещественное', bool: 'Логическое', string: 'Строка' };
export function RustTagBinding({
  component,
  shape,
  id,
}: {
  component: Component;
  shape: Shape;
  id: string;
}) {
  const [relative, setRelative] = useState(false);
  const [path, setPath] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<ValueType | null>(null);
  const value = hasValue(shape);
  const options = (Object.keys(types) as ValueType[])
    .filter((t) => acceptsValue(shape, t))
    .map((t) => ({ value: t, label: types[t] }));
  const valueType = type ?? options[0].value;
  const source = shape.props.source;
  const text = initialProps(component, shape)?.text ?? shape.props.text ?? '';
  const choices = [...component.properties, ...component.internalTags]
    .filter((p) => acceptsValue(shape, p.valueType))
    .map((p) => ({
      value: p.name,
      label: p.name,
      meta: types[p.valueType],
    }));
  const bound = component.properties.find((p) => p.name === source)?.tag;
  if (!value && !hasCaption(shape))
    return (
      <p className="text-sm text-muted-foreground">
        Для отображения тега выберите индикатор, поле ввода или фигуру с надписью.
      </p>
    );
  async function choose() {
    const selected = await pickTag();
    if (selected) {
      setRelative(false);
      setPath(selected);
      setName(selected.split('.').at(-1) ?? '');
    }
  }
  return (
    <>
      <p className="text-xs text-muted-foreground">
        {value
          ? 'Значение фигуры берётся из свойства ПЛК или внутреннего тега.'
          : 'Вставьте тег в надпись. Чтобы убрать значение, удалите подстановку вместе со скобками.'}
      </p>
      {!value && (
        <Field size="sm" label="Шаблон надписи">
          <Input
            value={text}
            onChange={(e) => editRustProperty(id, { style: { text: e.target.value } })}
          />
        </Field>
      )}
      <PickerSelect
        aria-label="Тег компонента"
        className="w-full"
        placeholder={value ? 'Выберите тег' : 'Вставить в надпись'}
        emptyText="Нет подходящих тегов"
        value={value ? (source ?? null) : null}
        items={choices}
        onValueChange={(source) => editRustProperty(id, { source })}
      />
      {value && source && (
        <>
          <p className="break-all text-xs text-muted-foreground">
            {bound
              ? 'absolute' in bound
                ? bound.absolute
                : 'От устройства · ' + bound.relative
              : 'Внутренний тег · ' + source}
          </p>
          <Button size="sm" onClick={() => editRustProperty(id, { source: '' })}>
            Отвязать от фигуры
          </Button>
        </>
      )}
      <div className="space-y-3 border-t border-border pt-3">
        <p className="text-sm font-medium">Новое свойство ПЛК</p>
        <Button size="sm" className="w-full" onClick={choose}>
          Выбрать из базы каналов
        </Button>
        <Checkbox
          label="От устройства компонента"
          checked={relative}
          onChange={(e) => setRelative(e.target.checked)}
        />
        <Field size="sm" label={relative ? 'Относительный путь' : 'Полный путь'}>
          <Input
            placeholder={relative ? 'ST' : 'BN1.CIP.V101.ST'}
            value={path}
            onChange={(e) => setPath(e.target.value)}
          />
        </Field>
        <Field size="sm" label="Имя свойства">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field size="sm" label="Тип значения">
          <Select
            className="w-full"
            options={options}
            value={valueType}
            onValueChange={(v) => setType(v as ValueType)}
          />
        </Field>
        <Button
          variant="primary"
          size="sm"
          disabled={!path.trim() || !name.trim()}
          onClick={() => {
            if (
              editRustProperty(id, {
                source: name.trim(),
                tag: { path: path.trim(), valueType, relative },
              })
            ) {
              setPath('');
              setName('');
            }
          }}
        >
          Добавить и привязать
        </Button>
      </div>
    </>
  );
}
