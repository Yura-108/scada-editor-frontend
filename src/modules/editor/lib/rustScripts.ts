import type { Component } from '@/shared/contracts/rust/Component';
import type { ProjectDocument } from '@/shared/contracts/rust/ProjectDocument';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { ScriptKind } from '@/shared/contracts/rust/ScriptKind';
import type { Action } from '@/shared/contracts/rust/Action';

export type Kind = Exclude<ScriptKind, 'task' | 'stepCondition'>;
export const titles: Record<Kind, string> = {
  action: 'Действие',
  reaction: 'Реакция',
  formula: 'Формула',
  binding: 'Привязка',
  click: 'Обработчик клика',
};
export const api: Record<Kind, string[]> = {
  action: ['self', 'project', 'args', 'data', 'log'],
  reaction: ['self', 'project', 'data', 'log'],
  formula: ['self', 'project', 'data'],
  binding: ['self', 'project', 'setState'],
  click: ['self', 'project', 'runAction', 'openScene', 'showMenu'],
};
export type DocumentScript = {
  kind: Kind;
  label: string;
  path: string;
  code: string;
  actions: Action[];
  writes?: string[];
  set: (code: string) => void;
};

// Разбираем отдельную копию JSON. Меняется только поле выбранного скрипта.
// Ссылки на экземпляры шаблонов не раскрываем и не заменяем их содержимым.
export function readScripts(text: string) {
  return documentScripts(JSON.parse(text));
}

export function documentScripts(document: SceneDocument | ProjectDocument) {
  const scripts: DocumentScript[] = [];
  function visit(node: Component | ProjectDocument, path: string, key: string) {
    const actions = 'actions' in node ? node.actions : [];
    function add(
      kind: Kind,
      field: string,
      name: string,
      code: string,
      set: DocumentScript['set'],
      writes?: string[],
    ) {
      if (typeof code !== 'string' || typeof name !== 'string')
        throw new Error('Проверьте имя и код скрипта');
      scripts.push({
        kind,
        path: key + '.' + field,
        label: [path, titles[kind], name].join(' · '),
        code,
        actions,
        set,
        writes,
      });
    }
    for (const [i, tag] of node.internalTags.entries()) {
      const storage = tag.storage;
      if (storage.kind === 'computed')
        add('formula', `internalTags[${i}].storage.formula`, tag.name, storage.formula, (v) => {
          storage.formula = v;
        });
    }
    if (!('children' in node)) return;
    for (const [i, a] of node.actions.entries())
      add('action', `actions[${i}].script`, a.name, a.script, (v) => {
        a.script = v;
      });
    for (const [i, r] of node.reactions.entries())
      add(
        'reaction',
        `reactions[${i}].script`,
        r.name,
        r.script,
        (v) => {
          r.script = v;
        },
        r.writes,
      );
    for (const [i, b] of node.bindings.entries())
      add('binding', `bindings[${i}].code`, b.name, b.code, (v) => {
        b.code = v;
      });
    for (const [i, { on, run }] of node.gestures.entries()) {
      if (run.kind === 'script')
        add(
          'click',
          `gestures[${i}].run.code`,
          on === 'click' ? 'Клик' : 'Двойной клик',
          run.code,
          (v) => {
            run.code = v;
          },
        );
    }
    for (const [i, child] of node.children.entries())
      if ('component' in child)
        visit(child.component, path + ' / ' + child.component.name, `${key}.children[${i}]`);
  }
  if ('root' in document) visit(document.root, document.root.name, 'document.root');
  else visit(document, 'Проект', 'document');
  return { scripts, document };
}

export function scriptErrorLabel(message: string, scripts: DocumentScript[]) {
  return message.replace(/document(?:\.\w+|\[\d+\])+(?=:)/g, (path) => {
    const key = path.replace(/(\.children\[\d+\])\.component\b/g, '$1');
    return scripts.find((s) => s.path === key)?.label ?? path;
  });
}

export function applyScriptChanges(text: string, changes: ReadonlyMap<number, string>) {
  if (!changes.size) return text;
  const { scripts, document } = readScripts(text);
  for (const [index, code] of changes) scripts[index].set(code);
  return JSON.stringify(document, null, 2);
}
