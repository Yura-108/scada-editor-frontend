import { RustConflictDetails } from '../versions/RustConflictDetails';
import { useState } from 'react';
import type { SaveConflict } from '@/core/project';
import { Button } from '@/shared/ui/Button';
import { Textarea } from '@/shared/ui/field/Textarea';

type Props = {
  conflict: SaveConflict;
  load: () => Promise<{ document: unknown; version: number | null | undefined }>;
  reviewed?: number;
  onReview: (version: number) => void;
  busy: boolean;
};

export function RustConflictReview({ conflict, load, reviewed, onReview, busy }: Props) {
  const [loading, setLoading] = useState(false);
  const [server, setServer] = useState('');
  const [error, setError] = useState('');
  const version = conflict.current_version;
  async function compare() {
    if (!version) return;
    setLoading(true);
    setError('');
    try {
      const latest = await load();
      if (latest.version !== version || !latest.document)
        throw new Error('Версия снова изменилась. Повторите сохранение для нового сравнения.');
      setServer(JSON.stringify(latest.document, null, 2));
      onReview(version);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось получить документ');
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="mt-2 space-y-2 break-words text-sm">
      <p role="alert" className="font-medium text-destructive">
        Документ не сохранён. Базовая версия {conflict.base_version ?? 'неизвестна'}, на сервере{' '}
        {version ?? 'неизвестно'}.
      </p>
      {conflict.conflicts?.map(
        (row, i) => 'items' in row && <RustConflictDetails key={i} row={row} />,
      )}
      {conflict.incomplete || !version ? (
        <p>Данные конфликта неполные. Скопируйте свои правки и заново откройте документ.</p>
      ) : reviewed ? (
        <>
          <p>
            Перенесите нужные изменения из версии {reviewed} в ваш JSON выше. Сохранение заменит
            документ целиком.
          </p>
          <Textarea
            aria-label="Документ на сервере"
            readOnly
            className="h-40 font-mono"
            value={server}
          />
        </>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          disabled={loading || busy}
          onClick={() => void compare()}
        >
          Сравнить с версией {version}
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
