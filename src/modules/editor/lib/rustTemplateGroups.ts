import { TEMPLATE_GROUP_MAX_CHARS } from '@/shared/contracts/rust/constants';
import type { ComponentTemplateSummary } from '@/shared/contracts/rust/ComponentTemplateSummary';
import { rustNameError } from '@/shared/lib/rustNameError';

export function groupError(value: string) {
  return (
    rustNameError(value) ??
    (!value.trim()
      ? 'Введите название группы'
      : value !== value.trim()
        ? 'Уберите пробелы по краям'
        : Array.from(value).length > TEMPLATE_GROUP_MAX_CHARS
          ? 'Не более ' + TEMPLATE_GROUP_MAX_CHARS + ' символов'
          : undefined)
  );
}

export function templateGroups(items: ComponentTemplateSummary[], search = '') {
  const query = search.trim().toLowerCase();
  const groups = new Map<string, ComponentTemplateSummary[]>();
  for (const item of items) {
    if (!item.name.toLowerCase().includes(query)) continue;
    const key = item.group ?? '';
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups].sort(([a], [b]) => (a && b ? a.localeCompare(b, 'ru') : a ? -1 : 1));
}
