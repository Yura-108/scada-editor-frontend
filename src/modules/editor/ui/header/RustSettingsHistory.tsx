import { Banner } from '@/shared/ui/Banner';
import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { formatServerTime } from '@/shared/lib/serverTime';
import { VERSION_KIND_LABEL } from '../versions/formatVersion';
import { settingsVersions, settingsPreview, restoreSettings } from '../../api/rustSettingsHistory';

type Props = {
  id: number;
  current: number;
  prefix: string;
  allowed: () => boolean;
  onSaved?: () => void;
  back: () => void;
  close: () => void;
};
export function RustSettingsHistory({ id, current, prefix, allowed, onSaved, back, close }: Props) {
  const [time, setTime] = useState('');
  const [selection, select] = useState<number | string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = ['rust-settings-history', id, current];
  const list = useInfiniteQuery({
    queryKey: key,
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => settingsVersions(id, pageParam),
    getNextPageParam: (page) => page.nextBeforeVersion ?? undefined,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const preview = useQuery({
    queryKey: [...key, selection],
    enabled: selection !== undefined,
    queryFn: () => settingsPreview(id, selection!),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const data = preview.data;
  const source = data?.summary.version_no;
  const branch = data?.document.addressPrefix ?? '';
  function show(value: number | string) {
    setError('');
    if (value === selection && preview.isError) void preview.refetch();
    select(value);
  }
  async function restore() {
    if (!source || busy || source >= current) return;
    setBusy(true);
    setError('');
    try {
      if (
        !(await confirmModal({
          title: 'Восстановить настройки из версии №' + source + '?',
          description:
            'В проекте №' +
            id +
            ' появится новая версия настроек. Текущая версия №' +
            current +
            ' останется в истории. Префикс адресов — ' +
            (branch || 'не задан') +
            '.',
          confirmLabel: 'Создать новую версию',
          danger: true,
        }))
      )
        return;
      const created = await restoreSettings(id, source, current, allowed);
      toast.success('Настройки восстановлены. Создана версия №' + created);
      close();
      onSaved?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось восстановить настройки');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      size="xl"
      closeOnOverlay={false}
      onClose={() => {
        if (!busy) back();
      }}
      title="История настроек"
      description={'Проект №' + id + ' · Открытая версия №' + current}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={back}>
            К настройкам
          </Button>
          <Button
            disabled={busy || !source || source >= current || preview.isError}
            onClick={() => void restore()}
          >
            Восстановить
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-end gap-2 pb-4">
        <Field label="Дата и время на этом устройстве">
          <Input
            type="datetime-local"
            step="1"
            value={time}
            disabled={busy}
            onChange={(event) => {
              setTime(event.target.value);
              select(undefined);
              setError('');
            }}
          />
        </Field>
        <Button
          variant="secondary"
          disabled={busy || !Number.isFinite(Date.parse(time))}
          onClick={() => show(new Date(time).toISOString())}
        >
          Показать на дату
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-[17rem_1fr]">
        <div className="max-h-[45vh] space-y-2 overflow-auto">
          {list.isPending && <p>Загрузка истории…</p>}
          {list.data?.pages.map((page) =>
            page.versions.map((row) => (
              <button
                key={row.version_no}
                disabled={busy}
                aria-pressed={source === row.version_no}
                className="block w-full rounded-md border p-2 text-left text-sm break-words hover:bg-muted aria-pressed:border-primary aria-pressed:bg-muted"
                onClick={() => show(row.version_no)}
              >
                <strong>
                  №{row.version_no} · {VERSION_KIND_LABEL[row.kind]}
                </strong>
                <span className="block">{formatServerTime(row.created_at)}</span>
                {row.user_name}
                {row.restored_from && ' · из №' + row.restored_from}
                {row.comment && <span className="block text-muted-foreground">{row.comment}</span>}
              </button>
            )),
          )}
          {list.data?.pages[0]?.versions.length === 0 && <p>Нет сохранённых версий</p>}
          {list.error && <p role="alert">{list.error.message}</p>}
          {(list.hasNextPage || list.error) && (
            <Button
              disabled={busy || list.isFetching}
              onClick={() => void (list.hasNextPage ? list.fetchNextPage() : list.refetch())}
            >
              {list.error ? 'Повторить' : 'Показать ещё'}
            </Button>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          {selection === undefined ? (
            <p>Выберите версию или укажите дату для просмотра.</p>
          ) : preview.isPending ? (
            <p>Загрузка настроек…</p>
          ) : preview.error ? (
            <p role="alert">{preview.error.message}</p>
          ) : (
            data && (
              <>
                <strong>
                  Версия №{source} · {formatServerTime(data.summary.created_at)}
                </strong>
                <p className="break-all">Префикс адресов — {branch || 'не задан'}</p>
                {branch !== prefix && (
                  <Banner tone="warning">
                    Префикс изменится. Проверьте доступность ветки перед восстановлением.
                  </Banner>
                )}
                <pre className="max-h-[32vh] overflow-auto rounded-md bg-muted p-3 text-sm whitespace-pre-wrap break-all">
                  {JSON.stringify(data.document, null, 2)}
                </pre>
              </>
            )
          )}
          {error && <Banner tone="destructive">{error}</Banner>}
        </div>
      </div>
    </Modal>
  );
}
