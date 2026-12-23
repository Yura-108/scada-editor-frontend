import type { Node } from '@/shared/contracts/rust/Node';
import type { FieldError } from '@/shared/contracts/rust/FieldError';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { ProjectDocument } from '@/shared/contracts/rust/ProjectDocument';
import { rustProblemOf } from '@/shared/api/rustProblem';

export function fieldIssues(value: unknown): FieldError[] {
  return Array.isArray(value)
    ? value.filter(
        (e) => typeof e?.field === 'string' && typeof e.message === 'string' && e.message.trim(),
      )
    : [];
}

export class RustValidationError extends Error {
  constructor(readonly issues: FieldError[]) {
    super(
      issues.map(({ field, message }) => (field ? field + ': ' + message : message)).join('\n'),
    );
  }
}
export function validationIssues(status: number, payload: unknown) {
  if (status !== 400) return [];
  try {
    const problem = rustProblemOf(typeof payload === 'string' ? JSON.parse(payload) : payload);
    if (problem?.code === 'validation_failed') return fieldIssues(problem.errors);
  } catch {
    /* Текстовые ответы разбирает общий обработчик. */
  }
  return [];
}

// Сервер опускает обёртку component. Путь может относиться к ещё не загруженной версии.
export function issueTarget(document: SceneDocument | ProjectDocument, field: string) {
  const parts = field.replace(/(\.children\[\d+\])\.component\b/g, '$1').split('.');
  if (parts.shift() !== 'document') return;
  let owner;
  if ('root' in document) {
    if (parts.shift() !== 'root') return;
    owner = document.root;
    while (parts.length) {
      const child = /^children\[(\d+)\]$/.exec(parts[0]);
      if (!child) break;
      parts.shift();
      const node: Node | undefined = owner?.children?.[Number(child[1])];
      if (!node || typeof node !== 'object') return;
      if ('instance' in node) {
        if (parts.length || typeof node.instance?.key !== 'string') return;
        return {
          key: node.instance.key,
          label:
            'Экземпляр · ' +
            ((typeof node.instance.label === 'string' && node.instance.label) || node.instance.key),
        };
      }
      owner = node.component;
    }
  } else owner = document;
  const match = /^internalTags\[(\d+)\]\.name$/.exec(parts.join('.'));
  if (!match || !owner || typeof owner !== 'object') return;
  const tag = owner.internalTags?.[Number(match[1])];
  if (typeof tag?.name !== 'string') return;
  const component = 'children' in owner && typeof owner.name === 'string' ? owner : undefined;
  return { key: component?.key, label: component?.name ?? 'Проект', tag };
}

export function sceneIssues(document: SceneDocument, issues: FieldError[]) {
  return issues.map((issue) => {
    const target = issueTarget(document, issue.field);
    if (!target) return issue;
    return {
      ...issue,
      nodeKey: target.key,
      label: target.tag ? target.label + ' · ' + target.tag.name : target.label,
    };
  });
}
