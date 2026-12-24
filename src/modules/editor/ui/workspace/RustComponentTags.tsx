import { useState } from 'react';
import type { Component } from '@/shared/contracts/rust/Component';
import { Button } from '@/shared/ui/Button';
import Modal from '@/shared/ui/dialog/Modal';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { tagFields, valueTypes, type TagFields, type ComponentTag } from '../../lib/rustTagFields';
import type { TagEdit } from '../../lib/rustComponentTags';
import { editComponentTag } from '../../model/editRustProperty';
import { RustTagFields } from './RustTagFields';

type Props = { id: string; component: Component; root: boolean; disabled: boolean };
function detail(tag: ComponentTag) {
  if ('tag' in tag)
    return 'relative' in tag.tag ? 'От устройства · ' + tag.tag.relative : tag.tag.absolute;
  return { transient: 'До перезапуска', retained: 'Сохраняемый', computed: 'Вычисляемый' }[
    tag.storage.kind
  ];
}
export function RustComponentTags({ id, component, root, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ original: Component; data: TagFields; dirty: boolean }>();
  const [error, setError] = useState('');
  const title = root ? 'Теги корня схемы' : 'Теги компонента';
  function start(internal: boolean, tag?: ComponentTag) {
    setError('');
    setForm({ original: component, data: tagFields(internal, tag), dirty: false });
  }
  function apply(edit: TagEdit) {
    try {
      editComponentTag(id, form?.original ?? component, edit);
      setForm(undefined);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось изменить тег.');
    }
  }
  async function dismiss() {
    if (
      form?.dirty &&
      !(await confirmModal({
        title: 'Отменить правки тега?',
        confirmLabel: 'Отменить правки',
        danger: true,
      }))
    )
      return;
    if (form) setForm(undefined);
    else setOpen(false);
    setError('');
  }
  async function remove(tag: ComponentTag) {
    if (
      await confirmModal({
        title: 'Удалить «' + tag.name + '»?',
        description: 'Проверьте обращения к тегу в скриптах и других компонентах.',
        confirmLabel: 'Удалить',
        danger: true,
      })
    )
      apply({ key: tag.key, remove: true });
  }
  const heading = form ? (form.data.internal ? 'Внутренний тег' : 'Свойство ПЛК') : title;
  return (
    <>
      <Button size="sm" className="w-full" disabled={disabled} onClick={() => setOpen(true)}>
        {title} · {component.properties.length + component.internalTags.length}
      </Button>
      {open && (
        <Modal
          open
          title={heading}
          description={(root ? 'Корень схемы' : 'Компонент') + ' · ' + component.name}
          size="lg"
          closeOnOverlay={false}
          onClose={() => void dismiss()}
          footer={
            <>
              <Button onClick={() => void dismiss()}>{form ? 'Отмена' : 'Закрыть'}</Button>
              {form && (
                <Button
                  variant="primary"
                  disabled={disabled || !form.dirty}
                  onClick={() => apply({ fields: form.data })}
                >
                  Применить к схеме
                </Button>
              )}
            </>
          }
        >
          <fieldset className="min-w-0 space-y-5" disabled={disabled}>
            {form ? (
              <>
                <RustTagFields
                  data={form.data}
                  update={(changes) =>
                    setForm((f) => f && { ...f, data: { ...f.data, ...changes }, dirty: true })
                  }
                />
                {[...form.original.properties, ...form.original.internalTags].some(
                  (t) => t.key === form.data.key && t.name !== form.data.name,
                ) ? (
                  <p className="text-sm">
                    Проверьте имя в скриптах и других компонентах. Их код автоматически не меняется.
                  </p>
                ) : null}
              </>
            ) : (
              <>
                {[false, true].map((internal) => {
                  const tags = internal ? component.internalTags : component.properties;
                  return (
                    <section key={String(internal)} className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-medium">
                          {internal ? 'Внутренние теги' : 'Свойства ПЛК'}
                        </h3>
                        <Button variant="secondary" size="sm" onClick={() => start(internal)}>
                          {internal ? 'Добавить внутренний тег' : 'Добавить свойство'}
                        </Button>
                      </div>
                      {!tags.length && (
                        <p className="text-sm text-muted-foreground">
                          {internal ? 'Нет внутренних тегов' : 'Нет свойств ПЛК'}
                        </p>
                      )}
                      {tags.map((tag, i) => (
                        <div
                          key={tag.key}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2"
                        >
                          <div className="min-w-0 flex-1 break-all text-sm">
                            <span className="font-medium">{tag.name}</span> ·{' '}
                            {valueTypes[tag.valueType]}
                            <p className="text-xs text-muted-foreground">{detail(tag)}</p>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {([-1, 1] as const).map((move) => (
                              <Button
                                key={move}
                                size="sm"
                                variant="ghost"
                                aria-label={(move === 1 ? 'Ниже ' : 'Выше ') + tag.name}
                                disabled={!tags[i + move]}
                                onClick={() => apply({ key: tag.key, move })}
                              >
                                {move === 1 ? '↓' : '↑'}
                              </Button>
                            ))}
                            <Button size="sm" onClick={() => start(internal, tag)}>
                              Изменить
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => void remove(tag)}>
                              Удалить
                            </Button>
                          </div>
                        </div>
                      ))}
                    </section>
                  );
                })}
                <p className="text-sm text-muted-foreground">
                  Изменения попадут в черновик. Сохраните схему после правок.
                </p>
              </>
            )}
          </fieldset>
          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </Modal>
      )}
    </>
  );
}
