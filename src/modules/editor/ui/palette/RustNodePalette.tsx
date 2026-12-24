import { RustTemplateList } from '../project/RustTemplateList';
import { rustTemplateListKey } from '../../api/rustTemplates';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/field/Field';
import { PickerSelect } from '@/shared/ui/field/PickerSelect';
import { Input } from '@/shared/ui/field/Input';
import { rustComponentList } from '../../api/rustComponentList';
import { useEditorStore } from '../../model/editorStore';

export function RustNodePalette() {
  const elements = useEditorStore((s) => s.elements);
  const parent = useEditorStore((s) => s.rustParent);
  const armed = useEditorStore((s) => s.pendingPlacement?.rustNode);
  const [open, setOpen] = useState(false);
  const [id, setId] = useState('');
  const [revision, setRevision] = useState('');
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: rustTemplateListKey,
    staleTime: 0,
    queryFn: rustComponentList,
    enabled: open,
    retry: false,
  });
  const templates = data?.items ?? [];
  const selected = templates.find((t) => String(t.id) === id);
  const targets = elements.flatMap((e) =>
    e.rustDrawing ? [{ value: e.key, label: e.rustDrawing.name }] : [],
  );
  const version = Number(revision);
  function arm(template: boolean) {
    const { scene, setPendingPlacement, rustParent } = useEditorStore.getState();
    if (!scene) return;
    const item = template ? selected : undefined;
    if (template && !item) return;
    const key = item ? -2 : -1;
    setPendingPlacement(
      useEditorStore.getState().pendingPlacement?.id === key
        ? null
        : {
            id: key,
            type: 'custom',
            name: item?.name ?? 'Компонент',
            rustScene: scene,
            rustParent,
            rustNode: item ? { id: item.id, version } : 'component',
          },
    );
  }
  const cancel = () => useEditorStore.getState().setPendingPlacement(null);
  return (
    <div className="max-h-[55%] shrink-0 space-y-2 overflow-auto border-b border-border p-3">
      {targets.length > 1 && (
        <Field size="sm" label="Добавлять в">
          <PickerSelect
            aria-label="Родитель для вставки"
            placeholder="Компонент"
            className="w-full"
            items={targets}
            value={parent ?? targets[0].value}
            onValueChange={(key) =>
              useEditorStore.setState({ rustParent: key, pendingPlacement: null })
            }
          />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button
          size="sm"
          aria-pressed={armed === 'component'}
          variant={armed === 'component' ? 'primary' : 'secondary'}
          onClick={() => arm(false)}
        >
          Компонент
        </Button>
        <Button
          size="sm"
          aria-expanded={open}
          onClick={() => {
            cancel();
            setOpen(!open);
          }}
        >
          Шаблоны
        </Button>
      </div>
      {open && (
        <>
          {isError ? (
            <Button size="sm" onClick={() => void refetch()}>
              Повторить загрузку
            </Button>
          ) : isFetching && !data ? (
            <p role="status">Загрузка…</p>
          ) : (
            <RustTemplateList
              items={templates}
              selected={selected?.id}
              select={(item) => {
                cancel();
                setId(String(item.id));
                setRevision(String(item.versionNo));
              }}
            />
          )}
          {selected && (
            <>
              <p className="truncate text-sm font-medium" title={selected.name}>
                {selected.name}
              </p>
              <Field label={'Версия (до ' + selected.versionNo + ')'} size="sm">
                <Input
                  size="sm"
                  type="number"
                  min={1}
                  max={selected.versionNo}
                  value={revision}
                  onChange={(e) => {
                    cancel();
                    setRevision(e.target.value);
                  }}
                />
              </Field>
              <Button
                className="w-full"
                size="sm"
                variant="primary"
                aria-pressed={typeof armed === 'object'}
                disabled={
                  !Number.isSafeInteger(version) || version < 1 || version > selected.versionNo
                }
                onClick={() => arm(true)}
              >
                {typeof armed === 'object' ? 'Отменить вставку' : 'Вставить экземпляр'}
              </Button>
            </>
          )}
        </>
      )}
      {armed && (
        <p className="text-xs text-muted-foreground">
          Укажите точку на холсте. Esc отменяет вставку.
        </p>
      )}
    </div>
  );
}
