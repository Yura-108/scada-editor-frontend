import type { FieldError } from '@/shared/contracts/rust/FieldError';
import { Input } from '@/shared/ui/field/Input';
import { Field } from '@/shared/ui/field/Field';
import { issueTarget } from '../../lib/rustValidation';
import type { useRustDocument } from './RustDocumentFields';

export function RustDocumentIssues({
  issues,
  warning,
  draft,
  saving,
}: {
  issues: FieldError[];
  warning: boolean;
  draft: ReturnType<typeof useRustDocument>;
  saving: boolean;
}) {
  let document;
  try {
    document = JSON.parse(draft.json);
  } catch {
    /* Пока JSON неполный, показываем исходные пути. */
  }
  const doc = document && typeof document === 'object' ? document : null;
  return (
    <section role={warning ? 'status' : 'alert'} className="mb-3 space-y-2 break-words text-sm">
      <p className="font-medium">
        {warning ? 'Предупреждения автосохранения' : 'Документ не сохранён'}
      </p>
      {issues.map(({ field, message }, index) => {
        const target = doc ? issueTarget(doc, field) : undefined;
        const tag = target?.tag;
        if (tag)
          return (
            <Field
              key={index}
              label={target.label + ' · Имя внутреннего тега'}
              error={warning ? undefined : message}
              hint={warning ? message : undefined}
            >
              <Input
                value={tag.name}
                readOnly={saving}
                onChange={(event) => {
                  tag.name = event.target.value;
                  draft.setJson(JSON.stringify(doc, null, 2));
                }}
              />
              <span className="block break-all text-xs text-muted-foreground">{field}</span>
            </Field>
          );
        return (
          <div key={index}>
            {target && <p>{target.label}</p>}
            <p className={warning ? '' : 'text-destructive'}>
              {field ? draft.errorLabel(field + ': ' + message) : message}
            </p>
          </div>
        );
      })}
    </section>
  );
}
