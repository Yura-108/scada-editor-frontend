import type { ConflictEntry } from '@/core/project';

/** Удалённый на сервере компонент больше нельзя обновить по его прежнему ID. */
export function isDeletedServerComponent(conflict: ConflictEntry): boolean {
  return conflict.entity === 'component' && conflict.kind === 'DELETED_BY_THEM';
}
