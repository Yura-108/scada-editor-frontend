import { createContext, useContext, useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import type { ActionArg, ArgDecl, WriteResult } from '@/shared/contracts/rust';
import { WRITE_VALUES_MAX } from '@/shared/contracts/rust/constants';
import { DialogFrame } from '@/shared/ui/dialog/DialogFrame';
import { DialogHeader, DialogBody, DialogFooter } from '@/shared/ui/dialog/DialogParts';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Select } from '@/shared/ui/field/Select';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { ArgumentError, parseValue, resultLabel } from '../model/rustOperator';
import { uncertain } from '../model/rustActionChannel';

export type Operator = {
  level: number;
  release: number;
  project: number;
  submit: (id: string | null, args: ActionArg[]) => Promise<WriteResult[]>;
};
export const OperatorContext = createContext<Operator | null>(null);

type Props = {
  title: string;
  description: string;
  fields: ArgDecl[];
  id: string | null;
  fixed?: ActionArg[];
  close: () => void;
};
export function OperatorDialog({ title, description, fields, id, fixed = [], close }: Props) {
  const operator = useContext(OperatorContext)!;
  const [draft, setDraft] = useState<Map<string, string>>(
    () => new Map(fixed.map((a) => [a.name, String(a.value)])),
  );
  const [review, setReview] = useState<ActionArg[]>();
  const [errors, setErrors] = useState(new Map<string, string>());
  const [error, setError] = useState('');
  const [result, setResult] = useState<WriteResult[]>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  useEffect(
    () => () => {
      if (locked.current) toast.warning(title + ' · ' + uncertain, { duration: 12000 });
    },
    [title],
  );
  const update = (name: string, text?: string) => {
    const next = new Map(draft);
    if (text === undefined) next.delete(name);
    else next.set(name, text);
    setDraft(next);
  };
  function prepare() {
    const issues = new Map<string, string>(),
      args: ActionArg[] = [];
    setError('');
    for (const field of fields) {
      if (id === null && !draft.has(field.name)) continue;
      try {
        args.push({ name: field.name, value: parseValue(field, draft.get(field.name)) });
      } catch (e) {
        issues.set(field.name, (e as Error).message);
      }
    }
    setErrors(issues);
    if (issues.size) return;
    if (id === null && (!args.length || args.length > WRITE_VALUES_MAX)) {
      setError('Выберите от 1 до ' + WRITE_VALUES_MAX + ' тегов');
      return;
    }
    setReview(args);
  }
  async function submit() {
    if (!review || locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      setResult(await operator.submit(id, review));
    } catch (e) {
      if (e instanceof ArgumentError) setErrors(e.fields(review));
      if ((e as Error).message.includes(uncertain))
        toast.warning(title + ' · ' + uncertain, { duration: 12000 });
      setError((e as Error).message);
      setReview(undefined);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <DialogFrame
      size="lg"
      closeOnOverlay={false}
      showClose={!busy}
      onClose={() => {
        if (!locked.current) close();
      }}
    >
      <DialogHeader
        title={title}
        description={description + ' · Проект ' + operator.project + ' · prod №' + operator.release}
      />
      <DialogBody>
        <div className="space-y-4 break-words">
          {error && (
            <p role="alert" className="whitespace-pre-line text-destructive">
              {error}
            </p>
          )}
          {result ? (
            <div role="status" className="space-y-2">
              <strong>
                {result.every((r) => r.status === 'APPLIED')
                  ? 'Выполнено'
                  : 'Есть неподтверждённые операции'}
              </strong>
              {result.map((r, i) => (
                <p key={i} className={r.status === 'APPLIED' ? '' : 'text-destructive'}>
                  {r.path} · {resultLabel(r)}
                </p>
              ))}
            </div>
          ) : review ? (
            <>
              <p>{busy ? 'Ожидание ответа…' : 'Подтвердите отправку в действующий проект.'}</p>
              {review.map((a) => (
                <p key={a.name}>
                  {a.name} ={' '}
                  <strong className="whitespace-pre-wrap">{JSON.stringify(a.value)}</strong>
                </p>
              ))}
            </>
          ) : (
            <>
              {id === null && (
                <p>Отметьте теги для записи. Доступны только значения вашего уровня.</p>
              )}
              {fields.map((f) => {
                const name = f.name,
                  enabled = id !== null || draft.has(name),
                  value = draft.get(name) ?? '';
                const label = [f.label !== name ? f.label : null, name, f.valueType]
                  .filter(Boolean)
                  .join(' · ');
                const preset = fixed.some((a) => a.name === name);
                return (
                  <div key={name} className="space-y-1">
                    {id === null && (
                      <Checkbox
                        label={label}
                        checked={enabled}
                        onChange={(e) => update(name, e.target.checked ? '' : undefined)}
                      />
                    )}
                    {enabled && (
                      <Field
                        label={id === null ? 'Новое значение · ' + name : label}
                        error={errors.get(name)}
                        hint={[
                          f.min != null ? 'От ' + f.min : '',
                          f.max != null ? 'До ' + f.max : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {f.valueType === 'bool' ? (
                          <Select
                            disabled={preset}
                            value={value}
                            onValueChange={(v) => update(name, v)}
                            placeholder="Выберите значение"
                            options={[
                              { value: 'true', label: 'true' },
                              { value: 'false', label: 'false' },
                            ]}
                          />
                        ) : (
                          <Input
                            disabled={preset}
                            value={value}
                            onChange={(e) => update(name, e.target.value)}
                          />
                        )}
                      </Field>
                    )}
                  </div>
                );
              })}
              {!fields.length && <p>Действие без аргументов.</p>}
            </>
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button disabled={busy} onClick={close}>
          {result ? 'Закрыть' : 'Отмена'}
        </Button>
        {!result &&
          (review ? (
            <>
              <Button disabled={busy} onClick={() => setReview(undefined)}>
                Назад
              </Button>
              <Button disabled={busy} variant="primary" onClick={() => void submit()}>
                {id === null ? 'Записать' : 'Выполнить'}
              </Button>
            </>
          ) : (
            <Button variant="primary" onClick={prepare}>
              Проверить
            </Button>
          ))}
      </DialogFooter>
    </DialogFrame>
  );
}
