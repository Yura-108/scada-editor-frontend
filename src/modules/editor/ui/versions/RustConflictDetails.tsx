import type { RustConflictEntry } from '@/core/project';
import { CONFLICT_KIND_LABEL } from './formatVersion';

export function RustConflictDetails({
  row,
  login,
}: {
  row: RustConflictEntry;
  login?: string | null;
}) {
  const sameUser = !!login && login === row.their_user;
  const kind =
    sameUser && row.kind === 'DELETED_BY_THEM'
      ? 'Удалено в другой вкладке'
      : CONFLICT_KIND_LABEL[row.kind];
  const sides = [
    ['Было', row.base],
    ['У вас', row.yours],
    [sameUser ? 'В другой вкладке' : 'На сервере', row.theirs],
  ];
  return (
    <details className="[overflow-wrap:anywhere]">
      <summary className="cursor-pointer font-medium">
        {row.label}
        <span className="block text-xs text-muted-foreground">
          {kind}
          {row.their_user ? ` · ${row.their_user}` : ''}
        </span>
      </summary>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
        {sides.map(([title, value]) => (
          <div className="min-w-0" key={title}>
            <dt className="mb-1 font-medium text-muted-foreground">{title}</dt>
            <dd className="max-h-60 overflow-auto whitespace-pre-wrap font-mono">
              {value ? JSON.stringify(JSON.parse(value), null, 2) : 'Отсутствует'}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
