import type { Component } from '@/shared/contracts/rust/Component';
import type { Instance } from '@/shared/contracts/rust/Instance';
import type { TemplateRef } from '@/shared/contracts/rust/TemplateRef';
import type { TemplateDocument } from '@/shared/contracts/rust/TemplateDocument';
import type { Value } from '@/shared/contracts/rust/Value';
import type { DiagramElement } from '../types/editorElement.type';
import { DEPTH_MAX, COMPONENTS_MAX } from '@/shared/contracts/rust/constants';

export type Templates = Map<string, TemplateDocument>;
export const templateKeyOf = (ref: TemplateRef) => ref.id + ':' + ref.version;
export function loadedTemplates(elements: DiagramElement[]) {
  const result: Templates = new Map();
  for (const e of elements)
    if (e.rustTemplate) result.set(templateKeyOf(e.rustTemplate.ref), e.rustTemplate.document);
  return result;
}

// У каждого редактируемого контейнера свой свежий снимок рисунка. Перед перестройкой
// дерева берём эти снимки, иначе можно потерять ещё не сохранённые правки потомков.
export function treeRoot(elements: DiagramElement[]) {
  const map = new Map(
    elements.flatMap((e) => (e.rustDrawing ? [[e.rustDrawing.key, e.rustDrawing] as const] : [])),
  );
  function join(c: Component): Component {
    const latest = map.get(c.key);
    if (!latest) throw new Error('Не найден компонент «' + c.name + '».');
    return {
      ...latest,
      children: latest.children.map((n) =>
        'component' in n ? { component: join(n.component) } : n,
      ),
    };
  }
  const root = elements.find((e) => e.rustDrawing)?.rustDrawing;
  if (!root) throw new Error('Не найден корень схемы.');
  return join(root);
}

export async function prepareTemplates(
  root: Component,
  docs: Templates,
  load: (ref: TemplateRef) => Promise<TemplateDocument>,
) {
  let count = 0;
  const stack = new Set<string>();
  async function visit(node: Component, depth: number) {
    if (depth > DEPTH_MAX || ++count > COMPONENTS_MAX)
      throw new Error('Превышен предел глубины или числа компонентов.');
    for (const child of node.children) {
      if ('component' in child) {
        await visit(child.component, depth + 1);
        continue;
      }
      const ref = child.instance.template,
        key = templateKeyOf(ref);
      if (stack.has(key)) throw new Error('Циклическая ссылка на шаблон Rust');
      stack.add(key);
      const doc = docs.get(key) ?? (await load(ref));
      docs.set(key, doc);
      await visit(doc.root, depth + 1);
      stack.delete(key);
    }
  }
  await visit(root, 1);
}

export function instanceDefaults(doc: TemplateDocument, instance: Instance) {
  const result = new Map<string, Map<string, Value>>();
  const args = new Map(instance.args.map((a) => [a.param, a.value]));
  for (const { name, target } of doc.params) {
    const value = args.get(name);
    if (target.kind !== 'tagDefault' || value === undefined) continue;
    const tags = result.get(target.component) ?? new Map<string, Value>();
    tags.set(target.tag, value);
    result.set(target.component, tags);
  }
  return result;
}

// Уровни оператора и видимость действия сохраняются только как значения параметров экземпляра.
export function templateParams(doc: TemplateDocument) {
  const byKey = new Map<string, Component>();
  function visit(c: Component) {
    byKey.set(c.key, c);
    for (const n of c.children) if ('component' in n) visit(n.component);
  }
  visit(doc.root);
  return doc.params.map(({ name, label, target }) => {
    const c = byKey.get(target.component);
    const tag = 'tag' in target ? c?.internalTags.find((t) => t.key === target.tag) : undefined;
    const action = 'action' in target ? c?.actions.find((a) => a.key === target.action) : undefined;
    const writer = tag?.writers.find((w) => w.kind === 'operator');
    const value =
      target.kind === 'tagDefault'
        ? tag?.default
        : target.kind === 'writerLevel'
          ? writer?.level
          : target.kind === 'actionLevel'
            ? action?.level
            : action?.inMenu;
    const type =
      target.kind === 'tagDefault'
        ? tag?.valueType
        : target.kind === 'actionInMenu'
          ? 'bool'
          : 'level';
    return { name, label: label || name, type, value };
  });
}
