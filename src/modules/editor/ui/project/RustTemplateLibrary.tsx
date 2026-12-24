'use client';

import { RustTemplateList } from './RustTemplateList';
import { RustTemplateGroupDialog, type GroupOperation } from './RustTemplateGroupDialog';
import { rustComponentList } from '../../api/rustComponentList';
import { templateGroups } from '../../lib/rustTemplateGroups';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { useRustLibraryAccess } from './useRustLibraryAccess';
import { blankTemplate, RustTemplateDocumentDialog } from './RustTemplateDocumentDialog';
import { TemplateDetails } from './RustTemplateDetails';
import { createRustTemplate, rustTemplateListKey as listKey } from '../../api/rustTemplates';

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
    queryFn: rustComponentList,
    refetchOnMount: 'always',
  });
  const [selected, setSelected] = useState<number>();
  const [marked, setMarked] = useState<number[]>([]);
  const [operation, setOperation] = useState<GroupOperation>();
  const items = data?.items ?? [];
  const groups = templateGroups(items)
    .map(([name]) => name)
    .filter(Boolean);
  const checked = items.filter((t) => marked.includes(t.id)).map((t) => t.id);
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
        <div className="min-w-0 space-y-2">
          {canWrite && (
            <Button size="sm" onClick={() => setCreating(true)}>
              Новый шаблон
            </Button>
          )}
          {canWrite && checked.length > 0 && (
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="primary" onClick={() => setOperation({ ids: checked })}>
                Перенести ({checked.length})
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setMarked([])}>
                Сбросить
              </Button>
            </div>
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
          {data && (
            <RustTemplateList
              items={items}
              selected={selected}
              select={(item) => setSelected(item.id)}
              manage={
                canWrite
                  ? {
                      checked,
                      toggle: (id) =>
                        setMarked((prev) =>
                          prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id],
                        ),
                      rename: (original) =>
                        setOperation({
                          original,
                          ids: items.filter((t) => t.group === original).map((t) => t.id),
                        }),
                    }
                  : undefined
              }
            />
          )}
        </div>
        {selected !== undefined && items.some((item) => item.id === selected) && (
          <TemplateDetails
            key={selected}
            id={selected}
            canWrite={canWrite}
            onDeleted={() => setSelected(undefined)}
          />
        )}
      </div>
      {canWrite && operation && (
        <RustTemplateGroupDialog
          groups={groups}
          operation={operation}
          close={() => setOperation(undefined)}
          reset={() => {
            setOperation(undefined);
            setMarked([]);
          }}
        />
      )}
      {canWrite && creating && (
        <RustTemplateDocumentDialog
          title="Новый шаблон"
          groups={groups}
          document={blankTemplate}
          close={() => setCreating(false)}
          save={async (value, group) => {
            const id = await createRustTemplate(value, group);
            setSelected(id);
            void client.invalidateQueries({ queryKey: listKey });
          }}
        />
      )}
    </Modal>
  );
}
