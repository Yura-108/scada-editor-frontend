import { useId } from 'react';
import { Select } from '@/shared/ui/field/Select';
import { NumberInput } from '@/shared/ui/field/NumberInput';
import { TextInput } from '@/shared/ui/field/TextInput';
import { historyEditing } from '../../model/historyGroup';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';
import type { Component } from '@/shared/contracts/rust/Component';
import type { Style } from '../../lib/rustAppearance';
export type AppearanceFields = {
  props: ShapeProps;
  component: Component;
  change: (style: Style) => unknown;
};
export function Numeric({
  label,
  value,
  min = -10000000,
  max = 10000000,
  integer,
  change,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  integer?: boolean;
  change: (n: number) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1">
      <label className="text-xs font-medium" htmlFor={id}>
        {label}
      </label>
      <NumberInput
        {...historyEditing}
        id={id}
        value={value}
        min={min}
        max={max}
        className="w-full"
        onCommit={(n) => change(integer ? Math.round(n) : n)}
      />
    </div>
  );
}
export function Caption({
  label,
  value,
  change,
}: {
  label: string;
  value?: string;
  change: (v: string) => void;
}) {
  return (
    <label className="block space-y-1 text-xs font-medium">
      {label}
      <TextInput {...historyEditing} value={value ?? ''} className="w-full" onCommit={change} />
    </label>
  );
}
export function Choice({
  label,
  value,
  items,
  change,
}: {
  label: string;
  value: string;
  items: [string, string][];
  change: (v: string) => void;
}) {
  return (
    <div className="space-y-1 text-xs font-medium">
      {label}
      <Select
        aria-label={label}
        className="w-full"
        value={value}
        options={items.map(([value, label]) => ({ value, label }))}
        onValueChange={change}
      />
    </div>
  );
}
