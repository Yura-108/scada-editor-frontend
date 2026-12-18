'use client';

import { RustConflictDetails } from './RustConflictDetails';
import { AlertTriangle } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore } from '../../model/editorStore';
import { useSessionUserStore } from '@/core/access';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import {
  CONFLICT_KIND_LABEL,
  formatConflictEntity,
  formatConflictPath,
  SCENE_ORDER_CONFLICT_PATH,
} from './formatVersion';
import { conflictCirclePaths, conflictColumns, type ConflictLine } from '../../lib/conflictValues';
import { isDeletedServerComponent } from '../../lib/saveConflict';
import { exportSceneFile } from '../tools-panel/lib/exportSceneFile';

function ConflictValue({
  label,
  lines,
  className,
}: {
  label: string;
  lines: ConflictLine[];
  className: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 font-medium text-muted-foreground">{label}</dt>
      <dd className={`[overflow-wrap:anywhere] ${className}`}>
        {lines.length
          ? lines.map((line, i) => (
              <div key={i} title={line.title}>
                {line.text}
              </div>
            ))
          : '—'}
      </dd>
    </div>
  );
}

/**
 * Диалог расхождения версий (ответ 409 на сохранение).
 * Холст с правками остаётся на месте, пока пользователь сравнивает версии.
 */
export default function SaveConflictDialog() {
  const login = useSessionUserStore((s) => s.login);
  const isRustDraft = useEditorStore((s) => s.scene?.backend === 'rust');
  const elements = useEditorStore((s) => (s.saveConflict ? s.elements : null));
  const { saveConflict, dismissSaveConflict, saveOverConflict, previewVersion } = useEditorStore(
    useShallow((s) => ({
      saveConflict: s.saveConflict,
      dismissSaveConflict: s.dismissSaveConflict,
      saveOverConflict: s.saveOverConflict,
      previewVersion: s.previewVersion,
    })),
  );

  if (!saveConflict) return null;

  const { error, base_version, current_version, conflicts, incomplete } = saveConflict;
  const rows = conflicts ?? [];
  const overwriteBlocked = rows.some(
    (row) => isDeletedServerComponent(row) || (isRustDraft && row.kind === 'DELETED_BY_THEM'),
  );
  const circlePaths = elements ? conflictCirclePaths(elements) : new Set<string>();

  const ownChanges = Boolean(login && rows.length && rows.every((row) => row.their_user === login));
  const title = ownChanges
    ? 'Ваши правки пересеклись с сохранением из другой вкладки'
    : error === 'merge_conflict'
      ? 'В схеме есть пересекающиеся правки'
      : 'На сервере появилась новая версия схемы';

  return (
    <Modal
      open
      onClose={dismissSaveConflict}
      size="xl"
      icon={<AlertTriangle className="mt-1 shrink-0 text-warning" size={20} />}
      title={title}
      description={
        <>
          Вы правили версию {base_version ?? '—'}, а на сервере уже версия {current_version ?? '—'}.
          Ваши изменения не потеряны — они остались на холсте.
        </>
      }
      footer={
        <>
          <Button onClick={dismissSaveConflict}>
            {overwriteBlocked || incomplete ? 'Вернуться к правкам' : 'Отмена'}
          </Button>
          {!isRustDraft && current_version != null && (
            <Button
              onClick={() => {
                // Просмотр чужой версии откладывает наши правки в сторону и вернёт их
                // при выходе — сравнить можно, не рискуя работой.
                dismissSaveConflict();
                void previewVersion(current_version);
              }}
            >
              Посмотреть версию {current_version}
            </Button>
          )}
          {overwriteBlocked && !isRustDraft && (
            <Button variant="primary" onClick={exportSceneFile}>
              Скачать копию схемы
            </Button>
          )}
          {!overwriteBlocked && !incomplete && (
            <Button
              variant="primary"
              onClick={() => {
                void saveOverConflict();
              }}
            >
              {isRustDraft ? 'Применить мои координаты' : 'Сохранить поверх'}
            </Button>
          )}
        </>
      }
    >
      {overwriteBlocked && isRustDraft && (
        <p className="mb-3 text-sm">
          На сервере удалён объект, которого касаются ваши правки. Ваши координаты остались в этой
          вкладке.
        </p>
      )}
      {overwriteBlocked && !isRustDraft && (
        <p className="mb-3 text-sm">
          Сохранить поверх нельзя: в новой версии удалён компонент, который вы изменили. Скачайте
          копию схемы с вашими правками. Затем откройте актуальную схему в другой вкладке и
          перенесите в неё нужные изменения вручную.
        </p>
      )}
      {incomplete && (
        <p className="mb-3 text-sm text-muted-foreground">
          Сервер вернул неполные данные о конфликте. Повторная запись поверх серверной версии
          недоступна.
        </p>
      )}
      {rows.length ? (
        <ul className="space-y-3 text-sm">
          {rows.map((c, i) => {
            if ('items' in c)
              return (
                <li key={i} className="rounded-md border border-border p-3">
                  <RustConflictDetails row={c} login={login} />
                </li>
              );
            const state =
              c.entity === 'component_state' || c.entity === 'state'
                ? { path: c.path, circlePaths }
                : undefined;
            const values = isDeletedServerComponent(c)
              ? null
              : conflictColumns(c.base, c.yours, c.theirs, state);
            const sameUser = Boolean(login && c.their_user === login);
            const entity =
              c.path === SCENE_ORDER_CONFLICT_PATH
                ? 'порядок верхнего уровня'
                : formatConflictEntity(c.entity);
            const kind =
              sameUser && c.kind === 'DELETED_BY_THEM'
                ? 'Удалено в другой вкладке'
                : (CONFLICT_KIND_LABEL[c.kind] ?? c.kind);
            return (
              <li key={`${c.path}-${i}`} className="rounded-md border border-border p-3">
                <div className="font-medium [overflow-wrap:anywhere]">
                  {formatConflictPath(c.path)}
                </div>
                <div className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {entity} · {kind}
                  {c.their_user ? ` · ${c.their_user}` : ''}
                </div>
                {values === null ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Компонент с вашими правками остался на холсте.
                  </p>
                ) : values.summary ? (
                  <p className="mt-3 text-xs text-muted-foreground">{values.summary}</p>
                ) : (
                  <dl className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                    <ConflictValue
                      label="Было"
                      lines={values.base}
                      className="text-muted-foreground"
                    />
                    <ConflictValue
                      label="У вас"
                      lines={values.yours}
                      className="font-medium text-success"
                    />
                    <ConflictValue
                      label={sameUser ? 'В другой вкладке' : 'На сервере'}
                      lines={values.theirs}
                      className="font-medium text-info"
                    />
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        !incomplete && (
          <p className="text-sm text-muted-foreground">
            {isRustDraft
              ? 'Сервер не прислал список расхождений. Можно применить свои изменения координат к текущей версии.'
              : `Список расхождений сервер не прислал. Откройте версию ${current_version ?? '—'}, чтобы сравнить, и решите: сохранить своё поверх или отказаться и перенести правки вручную.`}
          </p>
        )
      )}
    </Modal>
  );
}
