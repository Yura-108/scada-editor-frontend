import type { Component } from '@/shared/contracts/rust/Component';

// При повторе сохранения переносим только изменённые размеры.
// Сброс одного поля не должен отменять чужую настройку другого.
export function patchMonitorMenu(target: Component, before: Component, after: Component) {
  const menu = { ...target.monitorMenu };
  for (const field of ['width', 'fontSize', 'itemHeight'] as const) {
    const previous = before.monitorMenu?.[field],
      next = after.monitorMenu?.[field];
    if (previous === next) continue;
    if (menu[field] !== previous && menu[field] !== next)
      throw Error('Размеры меню монитора изменились на сервере. Проверьте настройки компонента.');
    if (next === undefined) delete menu[field];
    else menu[field] = next;
  }
  if (Object.keys(menu).length) target.monitorMenu = menu;
  else delete target.monitorMenu;
}
