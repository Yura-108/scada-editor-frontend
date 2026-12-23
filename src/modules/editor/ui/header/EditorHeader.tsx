'use client';

import React, { useState } from 'react';
import { PageHeader } from '@/shared/ui/page/PageHeader';
import type { SectionHelp } from '@/shared/ui/page/PageHelp';
import { EditorStatusBadges } from './EditorStatusBadges';
import { RustTemplateLibraryButton } from '../project/RustTemplateLibrary';
import { ProjectPicker } from './ProjectPicker';
import { RustDocumentActions } from './RustDocumentActions';
import { ScenePicker } from './ScenePicker';

/**
 * Шапка редактора — такая же, как у остальных разделов: выбор проекта и схемы слева,
 * статусы справа. Открытием списков управляет она: после выбора проекта сразу
 * раскрывается выбор схемы.
 */
export function EditorHeader({
  rust,
  help,
  helpSectionId,
}: {
  rust: boolean;
  help: SectionHelp;
  helpSectionId: string;
}) {
  const [projectOpen, setProjectOpen] = useState(false);
  const [sceneOpen, setSceneOpen] = useState(false);

  return (
    <PageHeader
      title="Редактор"
      shrinkContent={rust}
      className={rust ? 'gap-2' : undefined}
      actions={<EditorStatusBadges />}
      help={help}
      helpSectionId={helpSectionId}
    >
      <RustTemplateLibraryButton />
      <ProjectPicker
        open={projectOpen}
        onOpenChange={setProjectOpen}
        onPicked={() => setSceneOpen(true)}
      />
      <ScenePicker open={sceneOpen} onOpenChange={setSceneOpen} />
      {rust && <RustDocumentActions />}
    </PageHeader>
  );
}
