import { useState, type FormEvent } from 'react';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/field/Field';
import { Input } from '@/shared/ui/field/Input';
import { Textarea } from '@/shared/ui/field/Textarea';
import type { InstanceSummary, TopicAssignment } from '@/shared/contracts/rust';
import type { Change } from '../api/instances';

export type Editor =
  | { kind: 'create' }
  | { kind: 'edit'; instance: InstanceSummary }
  | { kind: 'topic'; instance: InstanceSummary; topic?: TopicAssignment };
const field = (data: FormData, name: string) => String(data.get(name) ?? '').trim();
export function parseForm(editor: Editor, form: FormData): Change {
  if (editor.kind === 'topic') {
    const name = editor.topic?.telemetryTopic ?? field(form, 'telemetry');
    if (!/^[a-zA-Z0-9._-]+$/.test(name) || name === '.' || name === '..')
      throw new Error('Проверьте имя топика телеметрии');
    if (!editor.topic && editor.instance.topics.some((t) => t.telemetryTopic === name))
      throw new Error('Топик уже назначен. Откройте его для изменения.');
    const pathPrefixes = field(form, 'paths')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!pathPrefixes.length || new Set(pathPrefixes).size !== pathPrefixes.length)
      throw new Error('Укажите префиксы без повторов, по одному в строке');
    const commandsTopic = field(form, 'commands'),
      resultsTopic = field(form, 'results');
    if (!commandsTopic || !resultsTopic) throw new Error('Укажите оба топика');
    return {
      kind: 'topic',
      id: editor.instance.id,
      name,
      data: { commandsTopic, resultsTopic, pathPrefixes },
    };
  }
  const id = editor.kind === 'edit' ? editor.instance.id : field(form, 'id');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id))
    throw new Error(
      'Идентификатор должен содержать от 1 до 64 латинских букв, цифр, дефисов или подчёркиваний',
    );
  const baseUrl = field(form, 'url'),
    dbRole = field(form, 'role'),
    description = field(form, 'description');
  if (!/^https?:\/\/[^\s/?#@\\]+$/i.test(baseUrl) || !URL.canParse(baseUrl))
    throw new Error('Укажите HTTP(S)-адрес без пути и параметров');
  if (!dbRole) throw new Error('Укажите роль базы данных');
  const data = { baseUrl, dbRole, ...(description ? { description } : {}) };
  return editor.kind === 'create'
    ? { kind: 'create', data: { id, ...data } }
    : { kind: 'edit', id, data };
}

export function RuntimeForm({
  editor,
  save,
  cancel,
}: {
  editor: Editor;
  save: (change: Change) => void;
  cancel: () => void;
}) {
  const [error, setError] = useState('');
  const instance = editor.kind === 'create' ? undefined : editor.instance;
  const topic = editor.kind === 'topic' ? editor.topic : undefined;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      save(parseForm(editor, new FormData(event.currentTarget)));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <form className="max-w-2xl space-y-4 rounded-lg border bg-card p-5" onSubmit={submit}>
      <h2 className="font-semibold">
        {editor.kind === 'create'
          ? 'Новый экземпляр'
          : editor.kind === 'edit'
            ? 'Изменить экземпляр ' + instance?.id
            : 'Топик телеметрии · ' + instance?.id}
      </h2>
      {editor.kind === 'topic' ? (
        <>
          <Field label="Топик телеметрии">
            <Input
              name="telemetry"
              required
              readOnly={!!topic}
              defaultValue={topic?.telemetryTopic}
            />
          </Field>
          <Field label="Топик команд">
            <Input required name="commands" defaultValue={topic?.commandsTopic} />
          </Field>
          <Field label="Топик результатов">
            <Input required name="results" defaultValue={topic?.resultsTopic} />
          </Field>
          <Field
            label="Префиксы путей"
            hint="По одному в строке. Префиксы разных топиков не должны пересекаться."
          >
            <Textarea
              required
              name="paths"
              rows={4}
              defaultValue={topic?.pathPrefixes.join('\n')}
            />
          </Field>
        </>
      ) : (
        <>
          {!instance && (
            <Field
              label="Идентификатор"
              hint="До 64 символов. Латинские буквы, цифры, дефис и подчёркивание."
            >
              <Input required name="id" maxLength={64} />
            </Field>
          )}
          <Field label="Адрес runtime" hint="HTTP или HTTPS, без пути">
            <Input
              required
              type="url"
              name="url"
              defaultValue={instance?.baseUrl}
              placeholder="https://runtime.example.org:8080"
            />
          </Field>
          <Field label="Роль PostgreSQL">
            <Input required name="role" defaultValue={instance?.dbRole} />
          </Field>
          <Field label="Описание">
            <Input name="description" defaultValue={instance?.description} />
          </Field>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={cancel}>Отмена</Button>
        <Button type="submit" variant="primary">
          Сохранить
        </Button>
      </div>
    </form>
  );
}
