import { useState } from 'react';
import { DocumentNotice, useDocumentNotice } from '@/shared/ui/DocumentNotice';
import { useEditorStore } from '../../model/editorStore';
import { reloadRustScene } from '../../model/reloadRustScene';
import StaleVersionBanner from './StaleVersionBanner';

export function RustSceneNotice() {
  const id = useEditorStore((s) =>
    s.sceneSource === 'draft' && s.scene?.backend === 'rust' ? s.scene.id : undefined,
  );
  const version = useEditorStore((s) => s.sceneVersion);
  const busy = useEditorStore((s) => s.isSaving);
  const dirty = useEditorStore((s) => s.isDirty);
  const preview = useEditorStore((s) => !!s.versionPreview);
  const [loading, setLoading] = useState(false);
  const notice = useDocumentNotice('scene', id, version, busy);
  if (!notice || !id || preview) return <StaleVersionBanner />;
  return (
    <div
      className="fixed bottom-16 z-toolbar flex justify-center px-2 pointer-events-none"
      style={{ left: 'var(--ws-left-m, 0px)', right: 'var(--ws-right-m, 0px)' }}
    >
      <div className="pointer-events-auto min-w-0">
        <DocumentNotice
          frame={notice}
          dirty={dirty}
          disabled={loading}
          reload={() => {
            setLoading(true);
            void reloadRustScene(id).finally(() => setLoading(false));
          }}
        />
      </div>
    </div>
  );
}
