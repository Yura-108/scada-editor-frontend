import type { ConflictKind as RustConflictKind } from '@/shared/contracts/rust/ConflictKind';
import { rustProblemOf } from '@/shared/api/rustProblem';
import {
  isSaveConflictBody,
  type RustConflictEntry,
  type ConflictKind,
  type SaveConflict,
} from '../types/editorVersion.types';

const CONFLICT_KINDS: Record<RustConflictKind, ConflictKind> = {
  both_modified: 'BOTH_MODIFIED',
  deleted_by_them: 'DELETED_BY_THEM',
  deleted_by_you: 'DELETED_BY_YOU',
  both_added: 'BOTH_ADDED',
};

function isVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

export function isRustMergeAddress(
  address: { node?: unknown; items?: unknown },
  reorder = false,
): address is Pick<RustConflictEntry, 'node' | 'items'> {
  const { node, items } = address;
  return (
    (node === undefined || (typeof node === 'string' && node.length > 0)) &&
    Array.isArray(items) &&
    items.every(
      (step, index) =>
        step &&
        typeof step.list === 'string' &&
        step.list.length > 0 &&
        (step.key === undefined
          ? reorder && index === items.length - 1
          : typeof step.key === 'string' && step.key.length > 0),
    )
  );
}

function validSide(side: unknown, absent: boolean) {
  return absent ? side === undefined : !!side && typeof side === 'object' && !Array.isArray(side);
}

function readConflict(value: unknown): RustConflictEntry | null {
  if (!value || typeof value !== 'object') return null;
  const { kind, entity, node, items, label, base, yours, theirs, theirAuthor } = value as Record<
    string,
    unknown
  >;
  if (
    typeof kind !== 'string' ||
    !Object.hasOwn(CONFLICT_KINDS, kind) ||
    typeof entity !== 'string' ||
    !entity ||
    !validSide(base, kind === 'both_added') ||
    !validSide(yours, kind === 'deleted_by_you') ||
    !validSide(theirs, kind === 'deleted_by_them') ||
    typeof label !== 'string' ||
    !label
  )
    return null;

  const address = { node, items: items === undefined ? [] : items };
  if (!isRustMergeAddress(address)) return null;
  return {
    kind: CONFLICT_KINDS[kind as RustConflictKind],
    entity,
    ...address,
    label,
    base: JSON.stringify(base),
    yours: JSON.stringify(yours),
    theirs: JSON.stringify(theirs),
    their_user: typeof theirAuthor === 'string' ? theirAuthor : undefined,
  };
}

/** Приводит ответы сохранения Java и Rust к данным окна сравнения версий. */
export function readSaveConflict(body: unknown): SaveConflict | null {
  return (
    readRustSaveConflict(body) ?? (!rustProblemOf(body) && isSaveConflictBody(body) ? body : null)
  );
}

export function readRustSaveConflict(body: unknown): SaveConflict | null {
  const problem = rustProblemOf(body);
  if (!problem) return null;

  const { code, baseVersion, currentVersion } = problem;
  if (code !== 'version_mismatch' && code !== 'merge_conflict') return null;
  const base = isVersion(baseVersion) ? baseVersion : null;
  const current = isVersion(currentVersion) ? currentVersion : null;
  const versions = { base_version: base, current_version: current };
  if (code === 'version_mismatch') {
    return base === null || current === null ? null : { error: code, ...versions };
  }

  const rows: unknown[] = Array.isArray(problem.conflicts) ? problem.conflicts : [];
  const conflicts = rows.map(readConflict).filter((row) => row !== null);
  const incomplete =
    base === null ||
    current === null ||
    base >= current ||
    !rows.length ||
    conflicts.length !== rows.length ||
    rows.some(
      (row) => !row || typeof row !== 'object' || !('items' in row) || row.items === undefined,
    );
  return { error: code, ...versions, conflicts, ...(incomplete && { incomplete: true }) };
}
