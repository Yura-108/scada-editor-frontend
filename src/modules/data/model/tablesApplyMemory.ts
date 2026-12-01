'use client';

import { useSyncExternalStore } from 'react';
import { createUuid } from '@/shared/lib/createUuid';

const PREFIX = 'scada.tables.awaiting-apply.';
const CHANGE = 'scada:tables-awaiting-apply';
const fallback = new Map<string, string | null>();

export function tablesApplyKey(login: string, projectId: number | null) {
  return login && projectId != null
    ? [PREFIX, encodeURIComponent(login), '.', projectId].join('')
    : null;
}

export function readTablesApply(key: string | null) {
  if (!key) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return fallback.get(key) ?? null;
  }
}

function writeTablesApply(key: string | null, value: string | null) {
  if (!key) return;
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    fallback.set(key, value);
  }
  window.dispatchEvent(new Event(CHANGE));
}

export function markTablesAwaitingApply(key: string | null) {
  writeTablesApply(key, createUuid());
}

export function acknowledgeTablesApply(key: string | null, token: string | null) {
  // Пока шёл запрос, в этой или другой вкладке могла появиться новая правка.
  if (token && readTablesApply(key) === token) writeTablesApply(key, null);
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith(PREFIX)) listener();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(CHANGE, listener);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(CHANGE, listener);
  };
}

export function useTablesAwaitingApply(key: string | null) {
  return useSyncExternalStore(
    subscribe,
    () => readTablesApply(key) !== null,
    () => false,
  );
}
