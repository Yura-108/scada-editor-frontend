import type { DeviceParamsType } from '../types/nodeTypes';
import { paramValueError } from './paramWidget';

export function paramErrors(
  params: DeviceParamsType[],
  edits: ReadonlyMap<string, string>,
  rust: boolean,
) {
  const errors = new Map<string, string>();
  const periods = params.filter((p) => p.name === 'Период');
  const modes = params.filter((p) => p.name === 'Тип опроса');
  const current = (p: DeviceParamsType) => (edits.get(String(p.key)) ?? p.value ?? '').trim();
  const changed = (p: DeviceParamsType) => edits.has(String(p.key));

  for (const p of params) {
    if (!changed(p)) continue;
    if (rust && p.name === 'Период') continue;
    const message =
      rust && p.name === 'Тип опроса'
        ? /^[01]?$/.test(current(p))
          ? null
          : 'Выберите опрос по периоду или каждый цикл'
        : paramValueError(p, current(p));
    if (message) errors.set(String(p.key), message);
  }

  // Rust проверяет итоговые настройки узла только при правке опроса.
  const target = periods.find(changed) ?? modes.find(changed);
  if (!rust || !target || modes.some((p) => current(p) === '1')) return errors;
  for (const period of periods) {
    const value = current(period);
    if (!value || (/^\+?\d+$/.test(value) && Number(value) >= 100 && Number(value) <= 86_400_000))
      continue;
    const key = String(changed(period) ? period.key : target.key);
    if (!errors.has(key))
      errors.set(key, 'Период опроса должен быть целым числом от 100 до 86 400 000 мс');
  }
  return errors;
}
