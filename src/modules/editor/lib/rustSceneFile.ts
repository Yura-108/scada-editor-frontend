import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { Component } from '@/shared/contracts/rust/Component';
import {
  DOCUMENT_BODY_LIMIT_BYTES,
  MODEL_FORMAT_VERSION,
  SHAPES_MAX,
  DEPTH_MAX,
  COMPONENTS_MAX,
} from '@/shared/contracts/rust/constants';
import { validateTree } from './rustNodes';
import { validateRustDocument } from './validateRustDocument';
import { documentScripts } from './rustScripts';

function object(value: unknown) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function key(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0;
}
function invalid(): never {
  throw Error(
    'Файл не содержит корректную схему Rust. Выберите JSON, экспортированный из редактора схем.',
  );
}

function checkDrawing(c: Component) {
  const shapes = new Map(c.drawing.map((s) => [s.key, s]));
  if (shapes.size !== c.drawing.length || shapes.size > SHAPES_MAX) invalid();
  const checked = new Set<string>();
  for (const s of c.drawing) {
    if (!key(s.key) || !key(s.kind) || !object(s.props)) invalid();
    // Проверяем цепочку родителей до передачи рисунка на холст.
    const path = new Set<string>();
    let parent = s.parent;
    while (parent !== undefined && !checked.has(parent)) {
      const group = shapes.get(parent);
      if (group?.kind !== 'group' || path.has(parent))
        throw Error('Проверьте вложенность групп в файле.');
      path.add(parent);
      parent = group.parent;
    }
    for (const id of path) checked.add(id);
  }
  for (const frame of c.frames) {
    if (
      !key(frame.key) ||
      !Array.isArray(frame.overrides) ||
      frame.overrides.some((o) => !shapes.has(o.shape) || !object(o.props))
    )
      invalid();
  }
}

export function checkFileSize(bytes: number) {
  if (bytes > DOCUMENT_BODY_LIMIT_BYTES) throw Error('Размер документа превышает 16 МиБ.');
}
export function parseSceneFile(text: string) {
  let document: SceneDocument;
  try {
    document = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw Error('Не удалось прочитать JSON. Проверьте содержимое файла.');
  }
  if (
    !object(document) ||
    !object(document.canvas) ||
    !object(document.root) ||
    !key(document.name) ||
    !Array.isArray(document.params)
  )
    invalid();
  if (document.v !== MODEL_FORMAT_VERSION)
    throw Error('Нужна версия формата схемы ' + MODEL_FORMAT_VERSION + '.');
  if ([document.canvas.w, document.canvas.h].some((n) => !Number.isFinite(n) || n <= 0))
    throw Error('Проверьте размеры листа.');
  let figures = 0,
    components = 0,
    instances = 0;
  function visit(c: Component, depth: number) {
    if (
      !object(c) ||
      !key(c.key) ||
      !key(c.name) ||
      !object(c.place) ||
      depth > DEPTH_MAX ||
      components + instances >= COMPONENTS_MAX
    )
      invalid();
    for (const list of [
      c.children,
      c.properties,
      c.internalTags,
      c.actions,
      c.gestures,
      c.links,
      c.reactions,
      c.bindings,
      c.frames,
      c.drawing,
    ]) {
      if (!Array.isArray(list) || !list.every(object)) invalid();
    }
    components++;
    checkDrawing(c);
    figures += c.drawing.length;
    for (const n of c.children) {
      const isComponent = 'component' in n;
      const isInstance = 'instance' in n;
      if (isComponent === isInstance) invalid();
      if (isComponent) visit(n.component, depth + 1);
      else {
        const item = n.instance;
        if (
          !key(item?.key) ||
          !object(item.place) ||
          !Array.isArray(item.args) ||
          !item.template ||
          [item.template.id, item.template.version].some((v) => !Number.isSafeInteger(v) || v < 1)
        )
          invalid();
        instances++;
      }
    }
  }
  try {
    visit(document.root, 1);
    validateTree(document.root);
    validateRustDocument(document);
    const { scripts } = documentScripts(document);
    return { document, figures, components, instances, scripts: scripts.length };
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) invalid();
    throw error;
  }
}
export type SceneFile = ReturnType<typeof parseSceneFile>;
