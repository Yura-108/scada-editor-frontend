import { useQuery } from '@tanstack/react-query';
import { Field } from '@/shared/ui/field/Field';
import { Select } from '@/shared/ui/field/Select';
import { Button } from '@/shared/ui/Button';
import { loadProjectBranches } from '../../api/rustProjectSettings';

export function RustAddressPrefix({
  id,
  value,
  onChange,
  disabled,
  error,
}: {
  id: number;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  error: string;
}) {
  const query = useQuery({
    queryKey: ['rust-project-branches', id],
    queryFn: () => loadProjectBranches(id),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const branches = query.data ?? [];
  const missing = !!value && !branches.includes(value);
  const hint = query.isPending
    ? 'Загрузка веток…'
    : (query.error?.message ??
      (!branches.length
        ? 'В проекте нет веток. Обратитесь к администратору.'
        : missing
          ? 'Сохранённый префикс отсутствует в списке. Выберите другую ветку.'
          : 'Для выпуска нужна ветка проекта. Префикс используется для относительных адресов ПЛК.'));
  return (
    <div className="mb-3 space-y-1">
      <Field label="Префикс адресов" error={error} hint={hint}>
        <Select
          value={value ? 'branch:' + value : ''}
          onValueChange={(v) => onChange(v.slice(7))}
          disabled={disabled || query.isFetching || query.isError || !branches.length}
          options={[
            { value: '', label: 'Не задан' },
            ...(missing ? [{ value: 'branch:' + value, label: value, disabled: true }] : []),
            ...branches.map((b) => ({ value: 'branch:' + b, label: b })),
          ]}
        />
      </Field>
      {(query.isError || error || !branches.length) && !query.isFetching && (
        <Button
          size="sm"
          variant="secondary"
          disabled={disabled}
          onClick={() => void query.refetch()}
        >
          Обновить ветки
        </Button>
      )}
    </div>
  );
}
