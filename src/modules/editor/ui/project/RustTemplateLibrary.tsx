'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { useRustLibraryAccess } from './useRustLibraryAccess';
import { blankTemplate, RustTemplateDocumentDialog } from './RustTemplateDocumentDialog';
import { TemplateDetails } from './RustTemplateDetails';
import {
  createRustTemplate,
  fetchRustTemplates,
  rustTemplateListKey as listKey,
} from '../../api/rustTemplates';

export function RustTemplateLibraryButton() {
  const access = useRustLibraryAccess();
  const [open, setOpen] = useState(false);
  if (!access) return null;
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Библиотека шаблонов
      </Button>
      {open && <RustTemplateLibrary canWrite={access.canWrite} close={() => setOpen(false)} />}
    </>
  );
}

function RustTemplateLibrary({ canWrite, close }: { canWrite: boolean; close: () => void }) {
  const client = useQueryClient();
  const { data, error, isPending, refetch } = useQuery({
    queryKey: listKey,
    queryFn: fetchRustTemplates,
  });
  const [selected, setSelected] = useState<number>();
  const [creating, setCreating] = useState(false);
  return (
    <Modal
      open
      onClose={close}
      title="Библиотека шаблонов"
      size="xl"
      closeOnOverlay={false}
      footer={
        <Button variant="secondary" onClick={close}>
          Закрыть
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(12rem,1fr)_2fr]">
        <div className="space-y-2">
          {canWrite && (
            <Button size="sm" onClick={() => setCreating(true)}>
              Новый шаблон
            </Button>
          )}
          {isPending && <p role="status">Загрузка шаблонов…</p>}
          {error && (
            <>
              <p role="alert">{error.message}</p>
              <Button size="sm" onClick={() => void refetch()}>
                Повторить
              </Button>
            </>
          )}
          {data?.items.length === 0 && <p>Шаблонов пока нет</p>}
          <ul className="max-h-96 space-y-1 overflow-y-auto">
            {data?.items.map((item) => (
              <li key={item.id}>
                <Button
                  className="w-full justify-between"
                  size="sm"
                  variant={selected === item.id ? 'secondary' : 'ghost'}
                  aria-pressed={selected === item.id}
                  onClick={() => setSelected(item.id)}
                >
                  <span className="truncate">{item.name}</span>
                  <span className="shrink-0">№ {item.versionNo}</span>
                </Button>
              </li>
            ))}
          </ul>
        </div>
        {selected !== undefined && (
          <TemplateDetails
            key={selected}
            id={selected}
            canWrite={canWrite}
            onDeleted={() => setSelected(undefined)}
          />
        )}
      </div>
      {creating && (
        <RustTemplateDocumentDialog
          title="Новый шаблон"
          document={blankTemplate}
          close={() => setCreating(false)}
          save={async (value) => {
            const id = await createRustTemplate(value);
            setSelected(id);
            void client.invalidateQueries({ queryKey: listKey });
          }}
        />
      )}
    </Modal>
  );
}
