import type { ConflictKind as RustConflictKind } from '@/shared/contracts/rust/ConflictKind';
import { rustProblemOf } from '@/shared/api/rustProblem';
import {
  isSaveConflictBody,
  type ConflictEntry,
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

function readConflict(value: unknown): ConflictEntry | null {
  if (!value || typeof value !== 'object') return null;
  const { kind, entity, path, label, base, yours, theirs, theirAuthor } = value as Record<
    string,
    unknown
  >;
  if (
    typeof kind !== 'string' ||
    !Object.hasOwn(CONFLICT_KINDS, kind) ||
    typeof entity !== 'string' ||
    !entity ||
    typeof path !== 'string' ||
    (path !== '' && !path.startsWith('/')) ||
    typeof label !== 'string' ||
    !label
  )
    return null;

  return {
    kind: CONFLICT_KINDS[kind as RustConflictKind],
    entity,
    path,
    label,
    base: JSON.stringify(base),
    yours: JSON.stringify(yours),
    theirs: JSON.stringify(theirs),
    their_user: typeof theirAuthor === 'string' ? theirAuthor : undefined,
  };
}

/** Приводит ответы сохранения Java и Rust к данным окна сравнения версий. */
export function readSaveConflict(body: unknown): SaveConflict | null {
  const problem = rustProblemOf(body);
  if (!problem) return isSaveConflictBody(body) ? body : null;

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
    base === null || current === null || !rows.length || conflicts.length !== rows.length;
  return { error: code, ...versions, conflicts, ...(incomplete && { incomplete: true }) };
}
