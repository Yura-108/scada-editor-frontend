'use client';

import { reloadRustScene } from '../../model/reloadRustScene';
import { useState } from 'react';
import { toast } from 'sonner';
import { fetchSceneWithVersion } from '@/core/project';
import { canEditRustSettings } from '../../model/canEditRustSettings';
import { useCurrentProjectGrant } from '@/core/access';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { ProjectDocument } from '@/shared/contracts/rust/ProjectDocument';
import { Button } from '@/shared/ui/Button';

import { loadRustSettings, saveRustSettings } from '../../api/rustProjectSettings';
import { useEditorStore } from '../../model/editorStore';
import { saveRustSceneDocument } from '../../model/saveRustDraft';

import { DocumentDialog, type DocumentEditor } from './RustDocumentDialog';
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

  function openSceneDocument() {
    if (!scene?.rustDocument || sceneVersion == null || sceneBusy) return;
    setEditor({
      title: 'Документ схемы',
      sceneId: scene.id,
      reload: async () => {
        if (await reloadRustScene(scene.id)) setEditor(null);
      },
      document: scene.rustDocument,
      validation: scene.rustValidation,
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
        <RustSettingsButton key={project.id} id={project.id} currentOnly />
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
      {editor && (
        <DocumentDialog key={editor.version} editor={editor} close={() => setEditor(null)} />
      )}
    </>
  );
}

export function RustSettingsButton({
  id,
  currentOnly = false,
  onSaved,
}: {
  id: number;
  currentOnly?: boolean;
  onSaved?: () => void;
}) {
  const [editor, setEditor] = useState<DocumentEditor | null>(null);
  const [loading, setLoading] = useState(false);
  const allowed = () => canEditRustSettings(id, currentOnly);
  async function openSettings() {
    if (!allowed()) {
      toast.error('Настройки доступны при редактировании черновика');
      return;
    }
    setLoading(true);
    try {
      const result = await loadRustSettings(id);
      if (!allowed()) return;
      setEditor({
        title: 'Настройки проекта',
        reload: openSettings,
        projectId: id,
        history: { allowed: () => Boolean(allowed()), onSaved },
        document: result.document,
        version: result.version.versionNo,
        async latest() {
          const latest = await loadRustSettings(id);
          return { document: latest.document, version: latest.version.versionNo };
        },
        async save(document, reviewed) {
          if (!allowed()) throw new Error('Выбран другой проект');
          await saveRustSettings(
            id,
            document as ProjectDocument,
            reviewed ?? result.version.versionNo,
          );
          toast.success('Настройки проекта сохранены');
          onSaved?.();
        },
      });
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Не удалось открыть настройки проекта');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button variant="secondary" size="sm" disabled={loading} onClick={() => void openSettings()}>
        Настройки проекта
      </Button>
      {editor && (
        <DocumentDialog key={editor.version} editor={editor} close={() => setEditor(null)} />
      )}
    </>
  );
}
