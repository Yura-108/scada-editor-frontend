import { useState } from 'react';
import type { Component } from '@/shared/contracts/rust/Component';
import type { MonitorMenu } from '@/shared/contracts/rust/MonitorMenu';
import { MONITOR_MENU_DEFAULTS, MONITOR_MENU_LIMITS, rustMonitorMenuStyles } from '@/core/scene';
import Modal from '@/shared/ui/dialog/Modal';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { editComponent } from '../../model/editRustProperty';

const fields = [
  ['width', 'Ширина, px', 'Авто'],
  ['fontSize', 'Шрифт, px', String(MONITOR_MENU_DEFAULTS.fontSize)],
  ['itemHeight', 'Высота пункта, px', String(MONITOR_MENU_DEFAULTS.itemHeight)],
] as const;
type Props = { component: Component; id: string; root: boolean; disabled: boolean };
export function RustMenuSettings({ component, id, root, disabled }: Props) {
  const [original, open] = useState<Component>();
  const title = root ? 'Меню монитора · корень схемы' : 'Меню монитора · компонент';
  return (
    <>
      <Button className="w-full" size="sm" disabled={disabled} onClick={() => open(component)}>
        {title}
      </Button>
      {original && (
        <Settings
          component={original}
          id={id}
          title={title}
          disabled={disabled}
          close={() => open(undefined)}
        />
      )}
    </>
  );
}
function Settings({
  component,
  id,
  title,
  disabled,
  close,
}: Omit<Props, 'root'> & { title: string; close: () => void }) {
  const [values, set] = useState<Partial<Record<keyof MonitorMenu, string>>>(() =>
    Object.fromEntries(fields.map(([k]) => [k, String(component.monitorMenu?.[k] ?? '')])),
  );
  const [error, setError] = useState('');
  const menu: MonitorMenu = {};
  const errors: Partial<Record<keyof MonitorMenu, string>> = {};
  for (const [key] of fields) {
    const value = values[key]?.trim();
    if (!value) continue;
    const n = Number(value);
    const { min, max } = MONITOR_MENU_LIMITS[key];
    if (!/^\d+$/.test(value) || n < min || n > max) errors[key] = 'Целое от ' + min + ' до ' + max;
    else menu[key] = n;
  }
  const invalid = Object.keys(errors).length > 0;
  const styles = rustMonitorMenuStyles(menu);
  const labels = component.actions.filter((a) => a.inMenu).map((a) => a.name);
  function apply() {
    if (disabled || invalid) return;
    try {
      editComponent(id, component, (current) => {
        const next = { ...current };
        if (Object.keys(menu).length) next.monitorMenu = menu;
        else delete next.monitorMenu;
        return next;
      });
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось изменить меню.');
    }
  }
  return (
    <Modal
      open
      onClose={close}
      title={title}
      description={component.name}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => set({})} disabled={disabled}>
            По умолчанию
          </Button>
          <Button variant="secondary" onClick={close}>
            Отмена
          </Button>
          <Button disabled={disabled || invalid} onClick={apply}>
            Применить к схеме
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {fields.map(([key, label, placeholder]) => {
            const { min, max } = MONITOR_MENU_LIMITS[key];
            return (
              <Field key={key} label={label} hint={min + '–' + max + ' px'} error={errors[key]}>
                <Input
                  inputMode="numeric"
                  disabled={disabled}
                  value={values[key] ?? ''}
                  placeholder={placeholder}
                  onChange={(e) => set({ ...values, [key]: e.target.value })}
                />
              </Field>
            );
          })}
        </div>
        <p className="text-sm text-muted-foreground">
          Пустое поле оставляет стандартный размер. Высота пункта минимальная, длинные подписи
          переносятся.
        </p>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">
            {labels.length ? 'Предпросмотр действий' : 'Пример меню'}
          </h3>
          <div className="overflow-auto rounded-lg bg-muted p-3">
            <div
              aria-label="Предпросмотр меню"
              role="group"
              style={styles.panel}
              className="w-max max-w-[min(90vw,24rem)] rounded-md border bg-card p-1 text-sm text-foreground shadow-sm"
            >
              <div className="px-3 py-1 text-xs break-all text-muted-foreground">
                {component.name}
              </div>
              {(labels.length ? labels : ['Пример действия']).map((label) => (
                <div key={label} className="rounded px-3 py-2 break-words" style={styles.item}>
                  {label}
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Пункты задаются в разделе «Скрипты». В мониторе состав меню зависит от прав оператора и
            доступных тегов.
          </p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
