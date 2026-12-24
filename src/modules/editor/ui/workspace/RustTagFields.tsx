import { pickTag } from '@/core/devices';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { Select } from '@/shared/ui/field/Select';
import { Textarea } from '@/shared/ui/field/Textarea';
import { type FieldProps, type TagFields, valueTypes } from '../../lib/rustTagFields';

function PlcFields({ data, update }: FieldProps) {
  async function choose() {
    const path = await pickTag();
    if (path)
      update({ relative: false, path, ...(!data.name && { name: path.split('.').at(-1) ?? '' }) });
  }
  return (
    <>
      <Field label="Подпись оператора">
        <Input value={data.label} onChange={(e) => update({ label: e.target.value })} />
      </Field>
      <Field label="Имя в ПЛК">
        <Input value={data.gatewayName} onChange={(e) => update({ gatewayName: e.target.value })} />
      </Field>
      <Field label="Адрес тега">
        <Select
          className="w-full"
          value={data.relative ? 'relative' : 'absolute'}
          options={[
            { value: 'relative', label: 'От устройства компонента' },
            { value: 'absolute', label: 'Полный путь' },
          ]}
          onValueChange={(v) => update({ relative: v === 'relative' })}
        />
      </Field>
      <Field label={data.relative ? 'Относительный путь' : 'Полный путь'}>
        <Input
          placeholder={data.relative ? 'ST' : 'BN1.CIP.V101.ST'}
          value={data.path}
          onChange={(e) => update({ path: e.target.value })}
        />
      </Field>
      <Button size="sm" onClick={() => void choose()}>
        Выбрать из базы каналов
      </Button>
    </>
  );
}

function LocalFields({ data, update }: FieldProps) {
  return (
    <>
      <Field label="Описание">
        <Input value={data.description} onChange={(e) => update({ description: e.target.value })} />
      </Field>
      <Field label="Хранение">
        <Select
          className="w-full"
          value={data.storage}
          onValueChange={(v) => update({ storage: v as TagFields['storage'] })}
          options={[
            { value: 'transient', label: 'До перезапуска' },
            { value: 'retained', label: 'Сохранять при перезапуске' },
            { value: 'computed', label: 'Вычислять по формуле' },
          ]}
        />
      </Field>
      <div className="col-span-full space-y-3">
        {data.storage === 'computed' ? (
          <Field label="Формула JavaScript">
            <Textarea
              rows={4}
              className="font-mono"
              placeholder="return 0"
              value={data.formula}
              onChange={(e) => update({ formula: e.target.value })}
            />
          </Field>
        ) : (
          <fieldset className="space-y-3 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-medium">Кто может записывать значение</legend>
            <div className="flex flex-wrap gap-4">
              <Checkbox
                label="Скрипты"
                checked={data.scripts}
                onChange={(e) => update({ scripts: e.target.checked })}
              />
              <Checkbox
                label="Оператор"
                checked={data.operator}
                onChange={(e) => update({ operator: e.target.checked })}
              />
              <Checkbox
                label="Рецепты"
                checked={data.recipes}
                onChange={(e) => update({ recipes: e.target.checked })}
              />
            </div>
            {data.operator && (
              <Field label="Уровень оператора">
                <Input value={data.level} onChange={(e) => update({ level: e.target.value })} />
              </Field>
            )}
            {data.recipes && (
              <Field label="Рецепты по одному в строке, пустой список — все">
                <Textarea
                  rows={2}
                  value={data.recipeNames}
                  onChange={(e) => update({ recipeNames: e.target.value })}
                />
              </Field>
            )}
            <Field label="Задачи по одной в строке">
              <Textarea
                rows={2}
                value={data.tasks}
                onChange={(e) => update({ tasks: e.target.value })}
              />
            </Field>
          </fieldset>
        )}
        <Checkbox
          label="Записывать в архив"
          checked={data.archive}
          onChange={(e) => update({ archive: e.target.checked })}
        />
        {data.archive && (
          <Field label="Зона нечувствительности">
            <Input value={data.deadband} onChange={(e) => update({ deadband: e.target.value })} />
          </Field>
        )}
      </div>
    </>
  );
}
export function RustTagFields({ data, update }: FieldProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Имя тега">
        <Input value={data.name} onChange={(e) => update({ name: e.target.value })} />
      </Field>
      <Field label="Тип значения">
        <Select
          className="w-full"
          value={data.valueType}
          onValueChange={(v) => {
            if (v !== data.valueType)
              update({
                valueType: v as TagFields['valueType'],
                initial: v === 'bool' ? 'false' : v === 'string' ? '' : '0',
              });
          }}
          options={Object.entries(valueTypes).map(([value, label]) => ({ value, label }))}
        />
      </Field>
      {!data.internal && (
        <Checkbox
          label="Задать начальное значение"
          checked={data.hasDefault}
          onChange={(e) => update({ hasDefault: e.target.checked })}
        />
      )}
      {(data.internal || data.hasDefault) && (
        <Field label="Начальное значение">
          {data.valueType === 'bool' ? (
            <Select
              className="w-full"
              value={data.initial}
              options={[
                { value: 'true', label: 'Истина' },
                { value: 'false', label: 'Ложь' },
              ]}
              onValueChange={(initial) => update({ initial })}
            />
          ) : (
            <Input value={data.initial} onChange={(e) => update({ initial: e.target.value })} />
          )}
        </Field>
      )}
      {data.internal ? (
        <LocalFields data={data} update={update} />
      ) : (
        <PlcFields data={data} update={update} />
      )}
    </div>
  );
}
