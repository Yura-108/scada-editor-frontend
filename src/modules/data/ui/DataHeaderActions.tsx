'use client';

import React from 'react';
import { CircleAlert, RefreshCw, Save, Trash2, Upload } from 'lucide-react';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';

/** Подпись второстепенной кнопки: на узком окне — только иконка, текст в подсказке. */
const secondaryLabel = 'hidden xl:inline';

/**
 * Кнопки справа в шапке «Данных»: номер версии документа вкладки, «Перечитать», «Удалить
 * таблицу», «Применить данные», «Сохранить». Без права правки остаются версия и «Перечитать».
 * На узком окне у второстепенных кнопок остаётся иконка с подсказкой — «Сохранить» всегда с подписью.
 */
export function DataHeaderActions({
  onVariablesTab,
  tablesTab,
  loaded,
  version,
  canWrite,
  canRemoveTable,
  tablesLoaded,
  tablesDirty,
  applying,
  awaitingApply,
  dirty,
  saving,
  invalidCells,
  onReload,
  onRemoveTable,
  onApply,
  onSave,
}: {
  onVariablesTab: boolean;
  tablesTab: boolean;
  loaded: boolean;
  version: number | null | undefined;
  canWrite: boolean;
  canRemoveTable: boolean;
  tablesLoaded: boolean;
  tablesDirty: boolean;
  applying: boolean;
  awaitingApply: boolean;
  dirty: boolean;
  saving: boolean;
  invalidCells: number;
  onReload: () => void;
  onRemoveTable: () => void;
  onApply: () => void;
  onSave: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5 2xl:gap-3">
      {loaded && version != null && (
        <span
          className="text-xs text-muted-foreground"
          title={onVariablesTab ? 'Версия набора автоматизации' : 'Версия таблиц'}
        >
          {onVariablesTab ? 'Автоматизация' : 'Таблицы'} v{version}
        </span>
      )}
      <IconButton
        icon={RefreshCw}
        label="Перечитать с сервера"
        variant="secondary"
        disabled={!loaded}
        onClick={onReload}
      />
      {canWrite && tablesTab && canRemoveTable && (
        <Button
          size="sm"
          className="text-destructive max-2xl:px-2"
          onClick={onRemoveTable}
          title="Удалить выбранную таблицу (применится при сохранении)"
          aria-label="Удалить таблицу"
        >
          <Trash2 size={14} />
          <span className="hidden 2xl:inline">Удалить таблицу</span>
        </Button>
      )}
      {canWrite ? (
        <>
          <span
            role="status"
            className={
              awaitingApply ? 'flex items-center gap-1 text-xs text-foreground' : 'sr-only'
            }
          >
            {awaitingApply && (
              <>
                <CircleAlert size={15} aria-hidden className="shrink-0 text-warning" />
                <span title="Таблицы сохранены и ждут применения">Не применено</span>
              </>
            )}
          </span>
          <Button
            size="sm"
            className="max-2xl:px-2"
            onClick={onApply}
            disabled={!tablesLoaded || tablesDirty || applying || saving}
            title={
              tablesDirty
                ? 'Сначала сохраните таблицы'
                : 'Применить данные: попросить автоматизацию перечитать сохранённые данные'
            }
            aria-label="Применить данные"
          >
            <Upload size={14} />
            <span className={secondaryLabel}>{applying ? 'Применяем…' : 'Применить данные'}</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="max-2xl:px-2"
            onClick={onSave}
            disabled={!loaded || !dirty || saving || (!onVariablesTab && invalidCells > 0)}
            title={
              !onVariablesTab && invalidCells > 0
                ? 'Исправьте ячейки с неверным значением'
                : undefined
            }
          >
            <Save size={14} />
            {saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </>
      ) : null}
    </div>
  );
}
