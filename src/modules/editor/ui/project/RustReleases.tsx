'use client';
import { RustSettingsButton } from '../header/RustDocumentActions';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/shared/ui/Badge';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Spinner } from '@/shared/ui/Spinner';
import { Input } from '@/shared/ui/field/Input';
import { DialogBody, DialogHeader, DialogFooter } from '@/shared/ui/dialog/DialogParts';
import { useCloseModal } from '@/shared/ui/dialog/useCloseModal';
import { formatServerTime } from '@/shared/lib/serverTime';
import { ReleaseReport } from './ReleaseReport';
import { releaseDetails, RejectedRelease } from '../../api/rustReleases';
import { useRustReleases } from './useRustReleases';

function Details({ id, no }: { id: number; no: number }) {
  const { data, error } = useQuery({
    queryKey: ['rust-release', id, no],
    queryFn: () => releaseDetails(id, no),
    retry: false,
  });
  if (error) return <Banner tone="destructive">{error.message}</Banner>;
  if (!data) return <Spinner label="Загрузка выпуска…" />;
  return (
    <div className="mt-2 space-y-2 break-all text-xs text-muted-foreground">
      <div>
        Формат {data.release.format} · Ключ {data.release.kid}
        <br />
        SHA-256 {data.release.digest}
      </div>
      {data.issues.length ? <ReleaseReport projectId={id} items={data.issues} /> : 'Замечаний нет'}
    </div>
  );
}

export function RustReleases({
  projectId,
  projectName,
}: {
  projectId: number;
  projectName: string;
}) {
  const close = useCloseModal();
  const [comment, setComment] = useState('');
  const [expanded, setExpanded] = useState<number>();
  const { editable, list, state, create, update } = useRustReleases(projectId, projectName);
  const busy = create.isPending || update.isPending;
  const runtime = state.error ? undefined : state.data;
  const prod = runtime?.prodReleaseNo;
  const active = runtime?.inOperation;
  const error = state.error || list.error;
  const canSubmit = editable && !busy && !!comment.trim();
  return (
    <>
      <DialogHeader
        title={`Выпуски проекта «${projectName}»`}
        description="Выпуск включает сохранённые документы проекта. Выбор prod определяет, какой выпуск будет исполняться."
      />
      <DialogBody className="flex flex-col gap-4">
        {error && (
          <Banner
            tone="destructive"
            actions={
              <Button
                size="sm"
                onClick={() => {
                  void state.refetch();
                  void list.refetch();
                }}
              >
                Повторить
              </Button>
            }
          >
            {error.message}
          </Banner>
        )}
        {runtime && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={active ? 'success' : 'neutral'}>
              {active ? 'В эксплуатации' : 'Вне эксплуатации'}
            </Badge>
            <span className="text-sm">{prod ? `prod №${prod}` : 'prod не назначен'}</span>
            {editable && (
              <Button
                size="sm"
                className="ml-auto disabled:bg-muted disabled:text-muted-foreground"
                aria-describedby={!prod && !active ? 'prod-hint' : undefined}
                disabled={busy || state.isFetching || (!prod && !active)}
                onClick={() => update.mutate(undefined)}
              >
                {active ? 'Вывести из эксплуатации' : 'Ввести в эксплуатацию'}
              </Button>
            )}
          </div>
        )}
        {editable && runtime && !active && !prod && (
          <p id="prod-hint" className="text-sm text-muted-foreground">
            Для ввода в эксплуатацию сначала назначьте prod-выпуск.
          </p>
        )}
        {update.error && <Banner tone="destructive">{update.error.message}</Banner>}
        {editable && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (canSubmit)
                create.mutate(comment.trim(), {
                  onSuccess: (result) => {
                    if (result) setComment('');
                  },
                });
            }}
          >
            <Input
              className="flex-1"
              aria-label="Комментарий к выпуску"
              placeholder="Что изменилось в выпуске"
              value={comment}
              disabled={busy}
              onChange={(e) => setComment(e.target.value)}
            />
            <Button
              type="submit"
              variant="primary"
              disabled={!canSubmit}
              className="disabled:opacity-60"
              aria-describedby={!comment.trim() ? 'comment-hint' : undefined}
            >
              Выпустить
            </Button>
          </form>
        )}
        {editable && !comment.trim() && (
          <p id="comment-hint" className="text-sm text-muted-foreground">
            Чтобы выпустить проект, заполните комментарий.
          </p>
        )}
        {create.error && (
          <Banner tone="destructive" title={create.error.message}>
            {create.error instanceof RejectedRelease && (
              <>
                <ReleaseReport projectId={projectId} items={create.error.issues} />
                {editable &&
                  create.error.issues.some((item) => item.code === 'address_prefix_missing') && (
                    <RustSettingsButton id={projectId} onSaved={() => create.reset()} />
                  )}
              </>
            )}
          </Banner>
        )}
        {create.data && (
          <Banner
            tone={create.data.warnings.length ? 'warning' : 'success'}
            title={
              create.data.unchanged
                ? `Изменений нет. Сохранён выпуск №${create.data.release.releaseNo}.`
                : `Создан выпуск №${create.data.release.releaseNo}`
            }
          >
            <ReleaseReport projectId={projectId} items={create.data.warnings} />
          </Banner>
        )}
        {(list.isPending || state.isPending || busy) && <Spinner label="Обновление данных…" />}
        {list.data?.releases.length === 0 && <EmptyState size="sm" title="Выпусков пока нет" />}
        <div className="divide-y rounded-lg border">
          {list.data?.releases.map((r) => (
            <div key={r.releaseNo} className="p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <strong>№{r.releaseNo}</strong>
                {prod === r.releaseNo && <Badge tone="success">prod</Badge>}
                <span className="text-muted-foreground">
                  {formatServerTime(r.createdAt)} · {r.author}
                </span>
                {r.warnings > 0 && <Badge tone="warning">Предупреждений {r.warnings}</Badge>}
                <Button
                  className="ml-auto"
                  size="sm"
                  variant="ghost"
                  aria-expanded={expanded === r.releaseNo}
                  onClick={() => setExpanded(expanded === r.releaseNo ? undefined : r.releaseNo)}
                >
                  {expanded === r.releaseNo ? 'Свернуть' : 'Подробнее'}
                </Button>
                {editable && runtime && prod !== r.releaseNo && (
                  <Button
                    size="sm"
                    disabled={busy || state.isFetching}
                    onClick={() => update.mutate(r.releaseNo)}
                  >
                    Сделать prod
                  </Button>
                )}
              </div>
              <div className="break-words">{r.comment}</div>
              {expanded === r.releaseNo && <Details id={projectId} no={r.releaseNo} />}
            </div>
          ))}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button disabled={busy} onClick={close}>
          Закрыть
        </Button>
      </DialogFooter>
    </>
  );
}
