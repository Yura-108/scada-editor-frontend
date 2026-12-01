'use client';

import { useSyncExternalStore } from 'react';

// Известные разделы со справкой — для меню пользователя.
export const HELP_SECTIONS = [
  { id: 'editor', label: 'Редактор схем' },
  { id: 'recipes', label: 'Редактор схем — Рецепты' },
  { id: 'monitor-live', label: 'Монитор — Живые данные' },
  { id: 'monitor-procedures', label: 'Монитор — Процедуры' },
  { id: 'monitor-archive', label: 'Монитор — Архив' },
  { id: 'actions', label: 'Действия операторов' },
  { id: 'log', label: 'Изменения базы каналов' },
  { id: 'channels', label: 'База каналов' },
  { id: 'automation-tasks', label: 'Автоматизация — Задачи' },
  { id: 'automation-watchdog', label: 'Автоматизация — Watchdog' },
  { id: 'automation-history', label: 'Автоматизация — История' },
  { id: 'data-tables', label: 'Данные проекта — Таблицы' },
  { id: 'data-variables', label: 'Данные проекта — Переменные' },
  { id: 'data-history', label: 'Данные проекта — История таблиц' },
  { id: 'admin-users', label: 'Администрирование — Пользователи' },
  { id: 'admin-branches', label: 'Администрирование — Ветки каталога' },
] as const;

const KEY = 'scada.section-help.hidden';
const CHANGE_EVENT = 'scada:section-help-visibility';
let hiddenOverride: string | null = null;

function readStoredHidden() {
  if (hiddenOverride !== null) return hiddenOverride;
  try {
    return window.localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

function parseHidden(raw: string): Set<string> {
  if (raw === '1' || raw === '["global"]') {
    return new Set(HELP_SECTIONS.map(({ id }) => id));
  }
  if (!raw || raw === '0') return new Set();

  try {
    const ids: unknown = JSON.parse(raw);
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

export function useSectionHelpHidden(sectionId: string) {
  return useSyncExternalStore(
    subscribe,
    () => parseHidden(readStoredHidden()).has(sectionId),
    () => false,
  );
}

export function useHiddenSectionHelp() {
  return parseHidden(useSyncExternalStore(subscribe, readStoredHidden, () => ''));
}

function writeHidden(raw: string) {
  try {
    if (raw) window.localStorage.setItem(KEY, raw);
    else window.localStorage.removeItem(KEY);
    hiddenOverride = null;
  } catch {
    // Если хранилище недоступно, настройка действует в текущей вкладке.
    hiddenOverride = raw;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function setSectionHelpHidden(sectionId: string, hidden: boolean) {
  const ids = parseHidden(readStoredHidden());
  if (hidden) ids.add(sectionId);
  else ids.delete(sectionId);
  writeHidden(JSON.stringify([...ids]));
}

export function showAllSectionHelp() {
  writeHidden('');
}
