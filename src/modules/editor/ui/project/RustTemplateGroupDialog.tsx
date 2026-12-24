import { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import Modal from '@/shared/ui/dialog/Modal';
import { Button } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/field/Input';
import { Field } from '@/shared/ui/field/Field';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { MOVE_TEMPLATES_MAX } from '@/shared/contracts/rust/constants';
import {
  MissingTemplateError,
  moveRustTemplates,
  rustTemplateListKey,
} from '../../api/rustTemplates';
import { groupError } from '../../lib/rustTemplateGroups';

export function GroupField({
  value,
  change,
  groups,
  error,
  disabled,
}: {
  value: string;
  change: (s: string) => void;
  groups: string[];
  error?: string;
  disabled: boolean;
}) {
  const id = useId();
  return (
    <Field label="Группа" error={error}>
      <Input
        list={id}
        placeholder="Выберите или введите название"
        value={value}
        disabled={disabled}
        onChange={(e) => change(e.target.value)}
      />
      <datalist id={id}>
        {groups.map((group) => (
          <option key={group} value={group} />
        ))}
      </datalist>
    </Field>
  );
}

export type GroupOperation = { ids: number[]; original?: string };
export function RustTemplateGroupDialog({
  operation,
  groups,
  close,
  reset,
}: {
  operation: GroupOperation;
  groups: string[];
  close: () => void;
  reset: () => void;
}) {
  const client = useQueryClient();
  const { ids, original } = operation;
  const [value, setValue] = useState(original ?? '');
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const invalid = remove ? undefined : groupError(value);
  const tooMany = ids.length > MOVE_TEMPLATES_MAX;
  async function submit() {
    if (busy || invalid || tooMany || value === original) return;
    setBusy(true);
    setError('');
    try {
      await moveRustTemplates(ids, remove ? null : value);
      await client.invalidateQueries({ queryKey: rustTemplateListKey, exact: true });
      toast.success(remove ? 'Шаблоны убраны из групп' : 'Группа обновлена');
      reset();
    } catch (cause) {
      if (cause instanceof MissingTemplateError) {
        await client.invalidateQueries({ queryKey: rustTemplateListKey, exact: true });
        toast.error(cause.message);
        reset();
        return;
      }
      setError(cause instanceof Error ? cause.message : 'Не удалось изменить группу');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) close();
      }}
      closeOnOverlay={false}
      title={original ? 'Переименовать группу' : 'Перенести шаблоны'}
      description={'Всего шаблонов — ' + ids.length}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            Отмена
          </Button>
          <Button
            variant="primary"
            disabled={busy || !!invalid || tooMany || value === original}
            onClick={() => void submit()}
          >
            {remove ? 'Убрать из групп' : original ? 'Переименовать' : 'Перенести'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {!remove && (
          <GroupField
            groups={groups}
            value={value}
            change={(s) => {
              setValue(s);
              setError('');
            }}
            error={value ? invalid : undefined}
            disabled={busy}
          />
        )}
        {!original && (
          <Checkbox
            label="Убрать из групп"
            checked={remove}
            disabled={busy}
            onChange={(e) => {
              setRemove(e.target.checked);
              setError('');
            }}
          />
        )}
        {original && value !== original && groups.includes(value) && (
          <p className="text-sm">Все шаблоны перейдут в существующую группу «{value}».</p>
        )}
        {tooMany && (
          <p role="alert">
            За один раз можно перенести до {MOVE_TEMPLATES_MAX} шаблонов. Выберите часть списка.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
