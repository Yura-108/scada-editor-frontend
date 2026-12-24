import { useState } from 'react';
import { toast } from 'sonner';
import type { Component } from '@/shared/contracts/rust/Component';
import { Select } from '@/shared/ui/field/Select';
import { TextInput } from '@/shared/ui/field/TextInput';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { useEditorStore } from '../../model/editorStore';
import { editComponent } from '../../model/editRustProperty';
import { activeFrame, changeFrame, type FrameEdit } from '../../lib/rustFrames';

export function RustFrames({
  component,
  root,
  id,
  disabled,
}: {
  component: Component;
  root: boolean;
  id: string;
  disabled: boolean;
}) {
  const selection = useEditorStore((s) => s.rustFrames);
  const ref = useEditorStore((s) =>
    s.selectedIds.length === 1
      ? s.elements.find((e) => e.key === s.selectedIds[0])?.rustShape
      : undefined,
  );
  const current = activeFrame(component, id, selection);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [rename, setRename] = useState<string>();
  const title = root ? 'Кадры корня схемы' : 'Кадры компонента';
  const label = root ? 'Кадр корня' : 'Кадр компонента';
  const options = [
    { value: 'base', label: 'Базовый рисунок' },
    ...component.frames.map((f) => ({ value: f.key, label: f.name })),
  ];
  function select(key: string) {
    useEditorStore.setState((s) => ({
      rustFrames: new Map(s.rustFrames).set(id, key === 'base' ? null : key),
    }));
  }
  function apply(edit: FrameEdit) {
    try {
      const next = changeFrame(component, edit);
      editComponent(id, component, () => next);
      if ('add' in edit) select(next.frames[next.frames.length - 1].key);
      if ('remove' in edit && edit.remove === current?.key) select('base');
      if ('add' in edit || 'rename' in edit || ('remove' in edit && rename === edit.remove)) {
        setRename(undefined);
        setName('');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Не удалось изменить кадр.');
    }
  }
  async function remove(key: string, frameName: string) {
    if (
      await confirmModal({
        title: 'Удалить кадр «' + frameName + '»?',
        description:
          'Все отличия от базового рисунка будут удалены. Проверьте вызовы setState в скриптах.',
        confirmLabel: 'Удалить',
        danger: true,
      })
    )
      apply({ remove: key });
  }
  return (
    <>
      <Button size="sm" className="w-full" disabled={disabled} onClick={() => setOpen(true)}>
        {title} · {component.frames.length}
      </Button>
      {component.frames.length > 0 && (
        <div className="space-y-1">
          <Select
            aria-label={label}
            className="w-full"
            disabled={disabled}
            value={current?.key ?? 'base'}
            options={options}
            onValueChange={select}
          />
          {current && (
            <p className="text-xs text-muted-foreground">
              В кадре сохраняются только отличия вида и положения фигур.
            </p>
          )}
          {current &&
            ref?.component === component.key &&
            current.overrides.some((o) => o.shape === ref.shape) && (
              <Button
                size="sm"
                disabled={disabled}
                onClick={() => apply({ reset: current.key, shape: ref.shape })}
              >
                Сбросить вид фигуры
              </Button>
            )}
        </div>
      )}
      {open && (
        <Modal
          open
          title={title}
          description={component.name}
          size="lg"
          onClose={() => {
            setOpen(false);
            setName('');
            setRename(undefined);
          }}
          closeOnOverlay={false}
          footer={
            <Button
              onClick={() => {
                setOpen(false);
                setName('');
                setRename(undefined);
              }}
            >
              Закрыть
            </Button>
          }
        >
          <div className="space-y-4">
            <div className="space-y-1 text-sm">
              Начальный кадр
              <Select
                aria-label="Начальный кадр"
                className="w-full"
                value={component.initialFrame ?? 'base'}
                options={options}
                disabled={disabled}
                onValueChange={(v) => apply({ initial: v === 'base' ? null : v })}
              />
            </div>
            <ul className="divide-y divide-border">
              {component.frames.map((f) => (
                <li className="flex items-center gap-2 py-2" key={f.key}>
                  <span className="min-w-0 flex-1 break-all text-sm">
                    {f.name}{' '}
                    <span className="text-xs text-muted-foreground">
                      · фигур с изменениями {f.overrides.length}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    disabled={disabled}
                    onClick={() => {
                      setRename(f.key);
                      setName(f.name);
                    }}
                  >
                    Переименовать
                  </Button>
                  <Button size="sm" disabled={disabled} onClick={() => void remove(f.key, f.name)}>
                    Удалить
                  </Button>
                </li>
              ))}
            </ul>
            <div className="flex items-end gap-2">
              <label className="min-w-0 flex-1 space-y-1 text-sm">
                Имя кадра
                <TextInput className="w-full" value={name} onCommit={setName} />
              </label>
              <Button
                variant="primary"
                disabled={disabled || !name.trim()}
                onClick={() => apply(rename ? { rename: name, key: rename } : { add: name })}
              >
                {rename ? 'Применить' : 'Добавить кадр'}
              </Button>
              {rename && (
                <Button
                  onClick={() => {
                    setRename(undefined);
                    setName('');
                  }}
                >
                  Отмена
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {rename
                ? 'После переименования обновите вызовы setState в скриптах вручную.'
                : 'Новый кадр наследует базовый рисунок. Выберите его в панели свойств для настройки фигур.'}
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
