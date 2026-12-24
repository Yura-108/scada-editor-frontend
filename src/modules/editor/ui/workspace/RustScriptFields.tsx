import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Select } from '@/shared/ui/field/Select';
import { Textarea } from '@/shared/ui/field/Textarea';
import { ARGS_MAX } from '@/shared/contracts/rust/constants';
import { argumentFields, type ScriptProps } from '../../lib/rustComponentScripts';
import { valueTypes } from '../../lib/rustTagFields';

function ActionFields({ data, update }: ScriptProps) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Уровень оператора">
          <Input value={data.level} onChange={(e) => update({ level: e.target.value })} />
        </Field>
        <Checkbox
          label="Показывать в меню монитора"
          checked={data.inMenu}
          onChange={(e) => update({ inMenu: e.target.checked })}
        />
      </div>
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Аргументы ({data.args.length})</h3>
        <Button
          size="sm"
          disabled={data.args.length >= ARGS_MAX}
          onClick={() => update({ args: [...data.args, argumentFields()] })}
        >
          Добавить аргумент
        </Button>
      </div>
      {data.args.map((arg, i) => {
        const change = (patch: Partial<typeof arg>) =>
          update({ args: data.args.map((a, j) => (i === j ? { ...a, ...patch } : a)) });
        const number = arg.valueType === 'int' || arg.valueType === 'float';
        return (
          <fieldset
            key={i}
            className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-3"
          >
            <legend className="text-xs">Аргумент {i + 1}</legend>
            <Field label="Имя аргумента" className="min-w-32 flex-1">
              <Input value={arg.name} onChange={(e) => change({ name: e.target.value })} />
            </Field>
            <Field label="Подпись" className="min-w-32 flex-1">
              <Input value={arg.label} onChange={(e) => change({ label: e.target.value })} />
            </Field>
            <Field label="Тип">
              <Select
                value={arg.valueType}
                options={Object.entries(valueTypes).map(([value, label]) => ({ value, label }))}
                onValueChange={(v) => change({ valueType: v as typeof arg.valueType })}
              />
            </Field>
            {number && (
              <>
                <Field label="Минимум" className="w-24">
                  <Input value={arg.min} onChange={(e) => change({ min: e.target.value })} />
                </Field>
                <Field label="Максимум" className="w-24">
                  <Input value={arg.max} onChange={(e) => change({ max: e.target.value })} />
                </Field>
              </>
            )}
            <Button
              size="sm"
              variant="ghost"
              aria-label={'Удалить аргумент ' + (i + 1)}
              onClick={() => update({ args: data.args.filter((_, j) => i !== j) })}
            >
              Удалить
            </Button>
          </fieldset>
        );
      })}
    </>
  );
}
export function RustScriptFields({ data, update }: ScriptProps) {
  return (
    <>
      <Field label="Имя скрипта">
        <Input value={data.name} onChange={(e) => update({ name: e.target.value })} />
      </Field>
      {data.kind === 'action' ? (
        <ActionFields data={data} update={update} />
      ) : data.kind === 'binding' ? (
        <>
          <Checkbox
            label="Привязка включена"
            checked={data.enabled}
            onChange={(e) => update({ enabled: e.target.checked })}
          />
          <Field label="Пути запуска по одному в строке. Пустой список — любое изменение">
            <Textarea
              rows={2}
              placeholder="ST"
              value={data.triggers}
              onChange={(e) => update({ triggers: e.target.value })}
            />
          </Field>
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Путь запуска">
              <Input
                placeholder="V11.ST"
                value={data.trigger}
                onChange={(e) => update({ trigger: e.target.value })}
              />
            </Field>
            <Field label="Зона нечувствительности">
              <Input
                placeholder="Не задана"
                value={data.deadband}
                onChange={(e) => update({ deadband: e.target.value })}
              />
            </Field>
          </div>
          <Checkbox
            label="Запускать при первом значении"
            checked={data.fireOnStartup}
            onChange={(e) => update({ fireOnStartup: e.target.checked })}
          />
          <Field label="Пути записи по одному в строке">
            <Textarea
              rows={2}
              placeholder="Режим"
              value={data.writes}
              onChange={(e) => update({ writes: e.target.value })}
            />
          </Field>
        </>
      )}
    </>
  );
}
