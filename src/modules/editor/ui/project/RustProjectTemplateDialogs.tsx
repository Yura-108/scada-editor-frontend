'use client';

import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { DialogBody, DialogHeader, DialogFooter } from '@/shared/ui/dialog/DialogParts';
import { useModalStore } from '@/shared/ui/dialog/modalStore';
import { useCloseModal } from '@/shared/ui/dialog/useCloseModal';
import { useModalCloseGuard } from '@/shared/ui/dialog/closeGuard';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { autobindRustProject, upgradeRustTemplate } from '../../api/rustTemplates';
import { runRustProjectMutation } from '../../model/rustProjectMutation';
import { useEditorStore } from '../../model/editorStore';
import { useCurrentProjectGrant } from '@/core/access';
import type { AutobindReport } from '@/shared/contracts/rust/AutobindReport';
import type { UpgradeReport } from '@/shared/contracts/rust/UpgradeReport';

export function openRustAutobind(projectId: number, projectName: string) {
  useModalStore
    .getState()
    .pushModal(<RustAutobindDialog projectId={projectId} projectName={projectName} />, {
      size: 'lg',
      closeOnOverlay: false,
    });
}
function RustAutobindDialog({
  projectId,
  projectName,
}: {
  projectId: number;
  projectName: string;
}) {
  const close = useCloseModal();
  const [root, setRoot] = useState('');
  const [report, setReport] = useState<AutobindReport>();
  const [busy, setBusy] = useState(false);
  useModalCloseGuard(() => !busy);
  const [error, setError] = useState('');
  async function bind() {
    setBusy(true);
    setError('');
    try {
      setReport(
        await runRustProjectMutation(projectId, () => autobindRustProject(projectId, root.trim())),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось запустить автопривязку');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <DialogHeader title="Автопривязка к базе каналов" description={projectName} />
      <DialogBody>
        {report ? (
          <div className="space-y-3">
            <p>
              Привязано устройств: {report.bound}. Изменено схем: {report.changed}.
            </p>
            <ChangedScenes scenes={report.scenes} />
            {(
              [
                ['Устройства не найдены', report.notFound],
                ['Нет полей', report.missingFields],
                ['Сохранены прежние привязки', report.kept],
              ] as const
            ).map(
              ([label, rows]) =>
                rows.length > 0 && (
                  <details key={label}>
                    <summary>
                      {label}: {rows.length}
                    </summary>
                    <ul className="pl-4">
                      {rows.map((row, index) => (
                        <li key={index}>
                          Схема {row.sceneId}, {row.component} · {row.detail}
                        </li>
                      ))}
                    </ul>
                  </details>
                ),
            )}
          </div>
        ) : (
          <Field
            label="Корень каталога"
            hint="Укажите полный путь в ветке проекта. Если ветки проекта изменились после входа, выйдите из учётной записи и войдите снова. Уже заданные другие устройства сохранятся."
          >
            <Input
              placeholder="Например, BN1.CIP"
              value={root}
              disabled={busy}
              onChange={(event) => setRoot(event.target.value)}
            />
          </Field>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" disabled={busy} onClick={close}>
          {report ? 'Закрыть' : 'Отмена'}
        </Button>
        {!report && (
          <Button disabled={busy || !root.trim()} onClick={() => void bind()}>
            {busy ? 'Привязка…' : 'Привязать'}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

function ChangedScenes({
  scenes,
}: {
  scenes: { id: number; name: string; versionNo: number; instances?: number }[];
}) {
  if (!scenes.length) return <p>Изменений нет</p>;
  return (
    <ul className="list-disc space-y-1 pl-4">
      {scenes.map((scene) => (
        <li key={scene.id}>
          {scene.name} · версия {scene.versionNo}
          {scene.instances !== undefined ? ` · экземпляров: ${scene.instances}` : ''}
        </li>
      ))}
    </ul>
  );
}

export function RustTemplateUpgradeDialog({
  templateId,
  version,
  close,
}: {
  templateId: number;
  version: number;
  close: () => void;
}) {
  const project = useEditorStore((state) => state.currentProject);
  const scene = useEditorStore((state) => state.scene);
  const canEdit = useCurrentProjectGrant().edit;
  const [onlyScene, setOnlyScene] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<UpgradeReport>();
  const sceneId = scene?.project_id === project?.id ? scene?.id : undefined;
  async function upgrade() {
    if (!project || !canEdit || (onlyScene && !sceneId)) return;
    setBusy(true);
    setError('');
    try {
      setReport(
        await runRustProjectMutation(project.id, () =>
          upgradeRustTemplate(project.id, templateId, {
            toVersion: version,
            ...(onlyScene && sceneId ? { scenes: [sceneId] } : {}),
          }),
        ),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось обновить экземпляры');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      title="Обновить экземпляры шаблона"
      description={`Версия ${version} · ${project?.name ?? 'Проект не выбран'}`}
      onClose={() => {
        if (!busy) close();
      }}
      closeOnOverlay={false}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={close}>
            {report ? 'Закрыть' : 'Отмена'}
          </Button>
          {!report && (
            <Button
              disabled={busy || !project || !canEdit || (onlyScene && !sceneId)}
              onClick={() => void upgrade()}
            >
              Обновить
            </Button>
          )}
        </>
      }
    >
      {report ? (
        <div className="space-y-3">
          <ChangedScenes scenes={report.scenes} />
          {report.droppedArgs.length > 0 && (
            <section>
              <p className="font-medium">Удалённые аргументы</p>
              <ul className="list-disc pl-4">
                {report.droppedArgs.map((row, index) => (
                  <li key={index}>
                    Схема {row.sceneId}, экземпляр {row.instance} · {row.param}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p>Выбранная версия заменит ссылки на шаблон. Несовместимые аргументы будут удалены.</p>
          {sceneId && (
            <Checkbox
              label="Только открытая схема"
              checked={onlyScene}
              onChange={(event) => setOnlyScene(event.target.checked)}
              disabled={busy}
            />
          )}
          {!onlyScene && (
            <p className="text-sm text-muted-foreground">
              Область обновления — все схемы проекта с этим шаблоном.
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </Modal>
  );
}
