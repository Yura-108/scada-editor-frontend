import isEqual from 'lodash/isEqual';
import type { Component } from '@/shared/contracts/rust/Component';
const lists = ['bindings', 'actions', 'reactions'] as const;
export function scriptsChanged(before: Component, after: Component) {
  return lists.some((key) => !isEqual(before[key], after[key]));
}
// Сначала сравниваем с исходной версией. Применяем после проверки жестов, которые ссылаются на действия.
export function patchScripts(target: Component, before: Component, after: Component) {
  if (!scriptsChanged(before, after)) return {};
  const result: Partial<Component> = {};
  for (const key of lists) {
    if (isEqual(before[key], after[key])) continue;
    if (
      !isEqual(target[key], before[key]) ||
      (key === 'actions' && !isEqual(target.gestures, before.gestures))
    )
      throw Error('На сервере изменились скрипты или события компонента. Проверьте новую версию.');
    Object.assign(result, { [key]: structuredClone(after[key]) });
  }
  return result;
}
