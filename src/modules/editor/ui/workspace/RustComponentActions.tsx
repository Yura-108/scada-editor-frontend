import { enterRustGroup, leaveRustGroup } from '../../model/rustGroup';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { treeRoot, type DiagramElement } from '@/core/scene';
import { NAME_MAX_CHARS } from '@/shared/contracts/rust/constants';
import { rustNameError } from '@/shared/lib/rustNameError';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { GroupField } from '../project/RustTemplateGroupDialog';
import { useRustLibraryAccess } from '../project/useRustLibraryAccess';
import { createRustTemplate, rustTemplateListKey } from '../../api/rustTemplates';
import { rustComponentList } from '../../api/rustComponentList';
import { groupError, templateGroups } from '../../lib/rustTemplateGroups';
import { findParent } from '../../lib/rustNodes';
import { componentTemplate } from '../../lib/rustComponentConversion';
import { convertRustSelection } from '../../model/rustNodes';
import { useEditorStore } from '../../model/editorStore';
import { canEditRustDraft } from '../../model/rustEditAccess';

function SaveToPalette({
  node,
  close,
  disabled,
}: {
  node: DiagramElement;
  close: () => void;
  disabled: boolean;
}) {
  const component = node.rustDrawing!;
  const [name, setName] = useState(component.name);
  const [group, setGroup] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: rustTemplateListKey,
    queryFn: rustComponentList,
    retry: false,
  });
  const groups = templateGroups(data?.items ?? [])
    .map(([key]) => key)
    .filter(Boolean);
  const invalid = group ? groupError(group) : undefined;
  const nameError =
    rustNameError(name) ??
    (Array.from(name.trim()).length > NAME_MAX_CHARS ? 'Слишком длинное имя' : undefined);
  const blocked = disabled || busy || !!invalid || !!nameError || !name.trim();
  async function save() {
    if (blocked) return;
    setBusy(true);
    setError('');
    try {
      const { elements, isSaving } = useEditorStore.getState();
      if (!canEditRustDraft() || isSaving || !elements.includes(node))
        throw Error('Компонент изменился. Откройте форму заново.');
      const current = findParent(treeRoot(elements), component.key);
      await createRustTemplate(componentTemplate(current, name), group || undefined);
      void client.invalidateQueries({ queryKey: rustTemplateListKey });
      toast.success('Шаблон добавлен в палитру');
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить шаблон.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      title="Сохранить в палитру"
      description="Создаётся отдельный шаблон. Компонент на схеме останется без изменений."
      closeOnOverlay={false}
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            Отмена
          </Button>
          <Button variant="primary" disabled={blocked} onClick={() => void save()}>
            Создать шаблон
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Имя шаблона" error={nameError}>
          <Input value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
        </Field>
        <GroupField
          groups={groups}
          value={group}
          change={setGroup}
          error={invalid}
          disabled={busy}
        />
        <p className="text-sm text-muted-foreground">
          Положение, поворот и устройство корня задаются при размещении экземпляра.
        </p>
        {error && (
          <p role="alert" className="text-sm break-words text-destructive">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

export function RustGroupControls({ disabled }: { disabled: boolean }) {
  const active = useEditorStore((s) =>
    s.elements.find((e) => e.key === s.activeGroupKey && (e.rustShape || e.rustDrawing)),
  );
  const group = useEditorStore((s) =>
    s.selectedIds.length === 1
      ? s.elements.find(
          (e) =>
            e.key === s.selectedIds[0] &&
            e.type === 'group' &&
            (e.rustDrawing || (e.rustShape && e.children.length)),
        )
      : undefined,
  );
  if (!active && !group) return null;
  return (
    <div className="space-y-2">
      {active && (
        <div className="rounded-md border border-border p-2 space-y-2">
          <p role="status" className="break-words text-sm">
            Внутри {active.rustDrawing ? 'компонента' : 'группы'} «{active.label || 'Группа'}»
          </p>
          <Button className="w-full" size="sm" disabled={disabled} onClick={leaveRustGroup}>
            {active.rustDrawing ? 'Выйти из компонента · Esc' : 'Выйти из группы · Esc'}
          </Button>
        </div>
      )}
      {group && (
        <Button
          className="w-full"
          size="sm"
          disabled={disabled}
          onClick={() => enterRustGroup(group.key)}
        >
          {group.rustDrawing ? 'Войти в компонент' : 'Войти в группу'}
        </Button>
      )}
    </div>
  );
}
export function RustComponentActions({
  node,
  disabled,
}: {
  node?: DiagramElement;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const access = useRustLibraryAccess();
  const shapes = useEditorStore((s) => {
    if (s.activeGroupKey && s.elements.some((e) => e.key === s.activeGroupKey && e.rustShape))
      return false;
    const ids = new Set(s.selectedIds);
    return (
      ids.size > 0 && s.elements.filter((e) => ids.has(e.key) && e.rustShape).length === ids.size
    );
  });
  if (shapes)
    return (
      <Button
        className="w-full"
        size="sm"
        disabled={disabled}
        onClick={() => convertRustSelection('extract')}
      >
        Создать компонент
      </Button>
    );
  if (!node?.rustDrawing) return null;
  return (
    <div className="space-y-2">
      {access?.canWrite && (
        <>
          <Button className="w-full" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
            Сохранить в палитру
          </Button>
          {open && <SaveToPalette node={node} disabled={disabled} close={() => setOpen(false)} />}
        </>
      )}
      <Button
        className="w-full"
        size="sm"
        disabled={disabled}
        onClick={() => convertRustSelection('unpack')}
      >
        Разобрать компонент
      </Button>
    </div>
  );
}
