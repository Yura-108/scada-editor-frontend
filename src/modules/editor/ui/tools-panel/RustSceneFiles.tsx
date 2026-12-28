import { useState, useRef } from 'react';
import { Download, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { SaveConflictError } from '@/core/project';
import type { SceneType } from '@/core/scene';
import { safeFileName } from '@/shared/lib/downloadJson';
import { downloadText } from '@/shared/lib/downloadText';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { TooltipBtn } from './TooltipBtn';
import { useEditorStore } from '../../model/editorStore';
import { exportRustDocument, importRustDocument } from '../../model/rustSceneFile';
import { checkFileSize, parseSceneFile, type SceneFile } from '../../lib/rustSceneFile';

function download() {
  try {
    const doc = exportRustDocument();
    const text = JSON.stringify(doc);
    checkFileSize(new Blob([text]).size);
    downloadText(safeFileName(doc.name, 'scheme') + '.json', text, 'application/json');
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Не удалось экспортировать схему.');
  }
}
export function RustSceneFiles({ disabled }: { disabled: boolean }) {
  const scene = useEditorStore((s) => s.scene);
  const version = useEditorStore((s) => s.sceneVersion);
  const busy = useEditorStore((s) => s.isDirty || !!s.pendingPlacement);
  const [open, setOpen] = useState(false);
  if (!scene?.rustDocument || version == null) return null;
  return (
    <>
      <TooltipBtn
        icon={<Upload size={16} />}
        label="Импорт схемы из файла"
        disabled={disabled}
        onClick={() => setOpen(true)}
      />
      <TooltipBtn
        icon={<Download size={16} />}
        label="Экспорт в файл"
        disabled={disabled}
        onClick={download}
      />
      {open && (
        <ImportScene
          key={scene.id + '-' + version}
          scene={scene}
          version={version}
          blocked={disabled || busy}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}
function ImportScene({
  scene,
  version,
  blocked,
  close,
}: {
  scene: SceneType;
  version: number;
  blocked: boolean;
  close: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<SceneFile>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function read(f: File) {
    setBusy(true);
    setFile(undefined);
    setError('');
    try {
      checkFileSize(f.size);
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer());
      setFile(parseSceneFile(text));
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : 'Выберите файл JSON в кодировке UTF-8.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!file || busy || blocked) return;
    setBusy(true);
    setError('');
    try {
      await importRustDocument(scene, version, file.document);
      close();
    } catch (e) {
      setError(
        e instanceof SaveConflictError
          ? 'Схема изменилась на сервере. Откройте свежую версию и повторите импорт.'
          : e instanceof Error
            ? e.message
            : 'Не удалось импортировать схему.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) close();
      }}
      closeOnOverlay={false}
      title="Импорт схемы из файла"
      description={'Черновик «' + scene.name + '», версия ' + version}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={close}>
            Отмена
          </Button>
          <Button variant="danger" disabled={busy || blocked || !file} onClick={() => void save()}>
            Заменить и сохранить
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        {blocked && !busy ? (
          <p>Завершите размещение фигур и сохраните изменения на холсте перед импортом.</p>
        ) : (
          <>
            <p>
              Выберите JSON схемы Rust размером до 16 МиБ. Используйте файлы из доверенного
              источника. Они могут содержать скрипты.
            </p>
            <input
              hidden
              ref={input}
              type="file"
              accept=".json,application/json"
              aria-label="Файл схемы Rust"
              disabled={busy}
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (f) void read(f);
              }}
            />
            <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
              {file ? 'Выбрать другой файл' : 'Выбрать файл'}
            </Button>
            {file && (
              <>
                <div className="rounded-lg border border-border p-3 break-words">
                  <strong>{file.document.name}</strong> · {file.document.canvas.w} ×{' '}
                  {file.document.canvas.h} px
                  <p>
                    Фигур — {file.figures}, компонентов с корнем — {file.components}, экземпляров
                    шаблонов — {file.instances}, скриптов — {file.scripts}.
                  </p>
                </div>
                <p>
                  Содержимое схемы «{scene.name}» будет заменено. Имя схемы сохранится. Ссылки на
                  шаблоны, другие схемы и теги останутся как в файле.
                </p>
              </>
            )}
          </>
        )}
        {busy && <p role="status">{file ? 'Проверка и сохранение…' : 'Чтение файла…'}</p>}
        {error && (
          <p role="alert" className="whitespace-pre-wrap break-words text-destructive">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
