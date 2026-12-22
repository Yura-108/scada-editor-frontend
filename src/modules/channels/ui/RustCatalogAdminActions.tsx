'use client';
import { rustNameError } from '@/shared/lib/rustNameError';

import { useState } from 'react';
import { Building2, FolderPlus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { readBackendError, useSessionUserStore } from '@/core/access';
import { OpenCreateProjectModal, OpenCreateSiteModal } from '@/core/devices';
import { Button } from '@/shared/ui/Button';
import { confirmModal, promptModal } from '@/shared/ui/dialog/confirmModal';

async function createProject() {
  const site = await promptModal({
    title: 'Выбрать площадку для новой базы',
    label: 'Название существующей площадки',
    validate: rustNameError,
    confirmLabel: 'Далее',
  });
  if (site?.trim()) OpenCreateProjectModal(site.trim());
}

export function RustCatalogAdminActions() {
  const enabled = useSessionUserStore((s) => s.rustBackend && s.admin);
  const [busy, setBusy] = useState(false);
  if (!enabled) return null;

  const resync = async () => {
    if (busy) return;
    const ok = await confirmModal({
      title: 'Перепубликовать настройки тегов?',
      description: 'Сервер поставит в очередь обновление настроек тегов для шлюза.',
      confirmLabel: 'Перепубликовать',
    });
    if (!ok) return;

    setBusy(true);
    try {
      const response = await fetch('/api/device/tag-settings/resync', { method: 'POST' });
      if (!response.ok) throw new Error(await readBackendError(response));
      toast.success('Перепубликация настроек тегов запущена');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось перепубликовать настройки');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        title="Создать площадку"
        aria-label="Создать площадку"
        onClick={OpenCreateSiteModal}
      >
        <Building2 size={14} />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        title="Создать базу каналов"
        aria-label="Создать базу каналов"
        onClick={() => void createProject()}
      >
        <FolderPlus size={14} />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        title="Перепубликовать настройки тегов"
        aria-label="Перепубликовать настройки тегов"
        disabled={busy}
        onClick={() => void resync()}
      >
        <RefreshCw size={14} />
      </Button>
    </>
  );
}
