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
  code: string;
  actions: Action[];
  writes?: string[];
  set: (code: string) => void;
};

// Разбираем отдельную копию JSON. Меняется только поле выбранного скрипта.
// Ссылки на экземпляры шаблонов не раскрываем и не заменяем их содержимым.
export function readScripts(text: string) {
  const document: SceneDocument | ProjectDocument = JSON.parse(text);
  const scripts: DocumentScript[] = [];
  function visit(node: Component | ProjectDocument, path: string) {
    const actions = 'actions' in node ? node.actions : [];
    function add(
      kind: Kind,
      name: string,
      code: string,
      set: DocumentScript['set'],
      writes?: string[],
    ) {
      if (typeof code !== 'string' || typeof name !== 'string')
        throw new Error('Проверьте имя и код скрипта');
      scripts.push({
        kind,
        label: [path, titles[kind], name].join(' · '),
        code,
        actions,
        set,
        writes,
      });
    }
    for (const tag of node.internalTags) {
      const storage = tag.storage;
      if (storage.kind === 'computed')
        add('formula', tag.name, storage.formula, (v) => {
          storage.formula = v;
        });
    }
    if (!('children' in node)) return;
    for (const a of node.actions)
      add('action', a.name, a.script, (v) => {
        a.script = v;
      });
    for (const r of node.reactions)
      add(
        'reaction',
        r.name,
        r.script,
        (v) => {
          r.script = v;
        },
        r.writes,
      );
    for (const b of node.bindings)
      add('binding', b.name, b.code, (v) => {
        b.code = v;
      });
    for (const { on, run } of node.gestures) {
      if (run.kind === 'script')
        add('click', on === 'click' ? 'Клик' : 'Двойной клик', run.code, (v) => {
          run.code = v;
        });
    }
    for (const child of node.children)
      if ('component' in child) visit(child.component, path + ' / ' + child.component.name);
  }
  if ('root' in document) visit(document.root, document.root.name);
  else visit(document, 'Проект');
  return { scripts, document };
}

export function applyScriptChanges(text: string, changes: ReadonlyMap<number, string>) {
  if (!changes.size) return text;
  const { scripts, document } = readScripts(text);
  for (const [index, code] of changes) scripts[index].set(code);
  return JSON.stringify(document, null, 2);
}
