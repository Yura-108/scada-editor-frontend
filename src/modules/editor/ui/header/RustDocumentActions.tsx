'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { fetchSceneWithVersion, SaveConflictError, type SaveConflict } from '@/core/project';
import { RustConflictReview } from './RustConflictReview';
import { useCurrentProjectGrant } from '@/core/access';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { ProjectDocument } from '@/shared/contracts/rust/ProjectDocument';
import { MODEL_FORMAT_VERSION } from '@/shared/contracts/rust/constants';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { Field } from '@/shared/ui/field/Field';
import { Textarea } from '@/shared/ui/field/Textarea';
import { loadRustSettings, saveRustSettings } from '../../api/rustProjectSettings';
import { useEditorStore } from '../../model/editorStore';
import { saveRustSceneDocument } from '../../model/saveRustDraft';

type DocumentEditor = {
  title: string;
  document: SceneDocument | ProjectDocument;
  version: number;
  latest: () => Promise<{ document: unknown; version: number | null | undefined }>;
  save: (text: unknown, reviewedVersion?: number) => Promise<unknown>;
};

function DocumentDialog({ editor, close }: { editor: DocumentEditor; close: () => void }) {
  const initial = JSON.stringify(editor.document, null, 2);
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<{ conflict: SaveConflict; reviewed?: number }>();
  const { conflict, reviewed } = review ?? {};
  async function submit() {
    setError('');
    let document: unknown;
    try {
      document = JSON.parse(text);
    } catch {
      setError('Исправьте синтаксис JSON.');
      return;
    }
    if (
      !document ||
      typeof document !== 'object' ||
      !('v' in document) ||
      document.v !== MODEL_FORMAT_VERSION
    ) {
      setError(`Укажите версию формата v = ${MODEL_FORMAT_VERSION}.`);
      return;
    }
    if (
      reviewed &&
      !(await confirmModal({
        title: 'Сохранить ваш JSON поверх версии ' + reviewed + '?',
        description:
          'Правки из этой версии, которые вы не перенесли в свой документ, будут потеряны.',
        confirmLabel: 'Сохранить поверх',
        danger: true,
      }))
    )
      return;
    setSaving(true);
    try {
      await editor.save(document, reviewed);
      close();
    } catch (cause) {
      if (cause instanceof SaveConflictError) {
        setReview({ conflict: cause.conflict });
        return;
      }
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить документ');
    } finally {
      setSaving(false);
    }
  }
  async function dismiss() {
    if (saving) return;
    if (
      text !== initial &&
      !(await confirmModal({
        title: 'Закрыть без сохранения?',
        confirmLabel: 'Закрыть',
        danger: true,
      }))
    )
      return;
    close();
  }
  return (
    <Modal
      open
      onClose={() => void dismiss()}
      closeOnOverlay={false}
      title={editor.title}
      description={`Версия документа ${editor.version}`}
      size="xl"
      footer={
        <>
          <Button variant="secondary" disabled={saving} onClick={() => void dismiss()}>
            Отмена
          </Button>
          <Button disabled={saving || text === initial} onClick={() => void submit()}>
            {saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </>
      }
    >
      <Field label="Документ JSON">
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          readOnly={saving}
          spellCheck={false}
          className={conflict ? 'h-40 font-mono' : 'h-[50vh] font-mono'}
        />
      </Field>
      {conflict && (
        <RustConflictReview
          key={conflict.current_version}
          conflict={conflict}
          load={editor.latest}
          reviewed={reviewed}
          onReview={(version) =>
            setReview((current) =>
              current?.conflict === conflict ? { conflict, reviewed: version } : current,
            )
          }
          busy={saving}
        />
      )}
      {error && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

export function RustDocumentActions() {
  const project = useEditorStore((state) => state.currentProject);
  const scene = useEditorStore((state) => state.scene);
  const sceneVersion = useEditorStore((state) => state.sceneVersion);
  const sceneBusy = useEditorStore(
    (state) => state.isDirty || state.isSaving || Boolean(state.versionPreview),
  );
  const draft = useEditorStore((state) => state.sceneSource === 'draft');
  const canEdit = useCurrentProjectGrant().edit;
  const [editor, setEditor] = useState<DocumentEditor | null>(null);
  const [loading, setLoading] = useState(false);

  async function openSettings() {
    if (!project || !canEdit) return;
    const id = project.id;
    setLoading(true);
    try {
      const result = await loadRustSettings(id);
      if (useEditorStore.getState().currentProject?.id !== id) return;
      setEditor({
        title: 'Настройки проекта',
        document: result.document,
        version: result.version.versionNo,
        async latest() {
          const latest = await loadRustSettings(id);
          return { document: latest.document, version: latest.version.versionNo };
        },
        async save(document, reviewed) {
          if (useEditorStore.getState().currentProject?.id !== id)
            throw new Error('Выбран другой проект');
          await saveRustSettings(
            id,
            document as ProjectDocument,
            reviewed ?? result.version.versionNo,
          );
          toast.success('Настройки проекта сохранены');
        },
      });
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Не удалось открыть настройки проекта');
    } finally {
      setLoading(false);
    }
  }
  function openSceneDocument() {
    if (!scene?.rustDocument || sceneVersion == null || sceneBusy) return;
    setEditor({
      title: 'Документ схемы',
      document: scene.rustDocument,
      version: sceneVersion,
      async latest() {
        const latest = await fetchSceneWithVersion(scene.project_id!, scene.id, { fresh: true });
        return { document: latest.scene.rustDocument, version: latest.version };
      },
      save: (document, reviewed) =>
        saveRustSceneDocument(scene, sceneVersion, document as SceneDocument, reviewed),
    });
  }
  return (
    <>
      {project && canEdit && draft && (
        <Button
          variant="secondary"
          size="sm"
          disabled={loading}
          onClick={() => void openSettings()}
        >
          Настройки проекта
        </Button>
      )}
      {scene?.rustDocument && canEdit && draft && (
        <Button
          variant="secondary"
          size="sm"
          disabled={sceneBusy || sceneVersion == null}
          title={sceneBusy ? 'Завершите сохранение или закройте просмотр версии' : undefined}
          onClick={openSceneDocument}
        >
          Документ схемы
        </Button>
      )}
      {editor && <DocumentDialog editor={editor} close={() => setEditor(null)} />}
    </>
  );
}
