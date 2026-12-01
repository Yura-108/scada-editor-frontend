'use client';

import React from 'react';
import { ArrowLeftToLine, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import {
  AUTOMATION_VALUE_TYPES,
  type AutomationIo,
  type AutomationValueType,
} from '@/core/automation';
import { compactButton } from './formStyles';
import { useDeviceSelection } from '@/core/devices';
import { Input } from '@/shared/ui/field/Input';
import { Select } from '@/shared/ui/field/Select';
import { fieldLabelSmClass } from '@/shared/ui/field/fieldStyles';

interface Props {
  title: string;
  rows: AutomationIo[];
  onChange: (rows: AutomationIo[]) => void;
  /** Подпись пустого поля тега. У шаблона тега нет — там это «пример», а не «путь». */
  tagPlaceholder?: string;
  selectedTag?: string | null;
}

/**
 * Входы или выходы задачи: alias для скрипта, путь тега ПЛК, тип значения.
 *
 * Переменную проекта сюда не подставляем: бэкенд отвергает тег `@var.*` во входах и выходах
 * (AutomationSetValidator.checkIo) — скрипт читает переменные через `vars`, пишет через `setVar`.
 */
export function IoTable({ title, rows, onChange, tagPlaceholder, selectedTag }: Props) {
  const sharedDevice = useDeviceSelection((s) => s.selectedDevice);
  const selectedDevice = selectedTag === undefined ? sharedDevice : selectedTag;

  const patch = (index: number, value: Partial<AutomationIo>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...value } : row)));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className={fieldLabelSmClass}>{title}</span>
        <Button
          className={compactButton}
          onClick={() => onChange([...rows, { alias: '', tag: '', value_type: 'float' }])}
        >
          <Plus size={14} />
          Добавить
        </Button>
      </div>
      {rows.map((row, i) => (
        <div
          key={i}
          className="grid grid-cols-[minmax(48px,0.65fr)_minmax(60px,1.35fr)_auto_72px_auto] gap-2 items-center"
        >
          <Input
            size="sm"
            className="min-w-0"
            aria-label={[title, i + 1, 'имя входа или выхода'].join(' ')}
            placeholder="alias"
            value={row.alias}
            onChange={(e) => patch(i, { alias: e.target.value })}
          />
          <div className="group relative min-w-0">
            <Input
              size="sm"
              className={row.tag ? 'w-full text-transparent focus:text-foreground' : 'w-full'}
              aria-label={[title, i + 1, 'путь тега'].join(' ')}
              placeholder={row.example_tag || tagPlaceholder || 'путь тега ПЛК'}
              value={row.tag}
              onChange={(e) => patch(i, { tag: e.target.value })}
              title={row.tag || row.example_tag || undefined}
            />
            {row.tag && (
              <span
                aria-hidden
                dir="rtl"
                className="pointer-events-none absolute inset-x-2.5 inset-y-0 content-center truncate text-sm group-focus-within:hidden"
              >
                <bdi dir="ltr">{row.tag}</bdi>
              </span>
            )}
          </div>
          <IconButton
            icon={ArrowLeftToLine}
            label="Подставить тег из дерева"
            variant="secondary"
            onClick={() => selectedDevice && patch(i, { tag: selectedDevice })}
            disabled={!selectedDevice}
            title={selectedDevice ? `Подставить ${selectedDevice}` : 'Выберите тег в дереве справа'}
          />
          <Select
            size="sm"
            aria-label={[title, i + 1, 'тип значения'].join(' ')}
            value={row.value_type}
            onValueChange={(v) => patch(i, { value_type: v as AutomationValueType })}
            options={AUTOMATION_VALUE_TYPES.map((t) => ({ value: t, label: t }))}
          />
          <IconButton
            icon={Trash2}
            label="Удалить строку"
            variant="danger"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
          />
        </div>
      ))}
    </div>
  );
}
