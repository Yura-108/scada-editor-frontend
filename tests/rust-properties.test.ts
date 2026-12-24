import { changeComponentTag } from '@/modules/editor/lib/rustComponentTags';
import { tagFields, buildTag } from '@/modules/editor/lib/rustTagFields';
import { it, expect } from 'vitest';
import {
  applyRustPositionEdits,
  collectRustPositionEdits,
  renderRustScene,
  replaceRustDrawing,
} from '@/core/scene';
import { editProperty, type PropertyEdit } from '@/modules/editor/lib/rustProperties';
import { readGestureArgs } from '@/modules/editor/lib/rustGestureArgs';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { Action } from '@/shared/contracts/rust/Action';

const action: Action = {
  key: 'a',
  name: 'Уровень',
  script: '',
  args: [{ name: 'n', valueType: 'int', min: 0, max: 10 }],
  level: 1,
  inMenu: false,
};
const doc: SceneDocument = {
  v: 1,
  name: 'Вода',
  params: [],
  canvas: { w: 800, h: 600 },
  root: {
    key: 'r',
    name: 'Корень',
    place: { x: 0, y: 0, w: 800, h: 600 },
    links: [],
    children: [],
    bindings: [],
    reactions: [],
    properties: [
      { key: 'p', name: 'LEVEL', tag: { relative: 'LEVEL' }, valueType: 'int', default: 13 },
    ],
    internalTags: [
      {
        key: 'i',
        name: 'ready',
        valueType: 'bool',
        default: true,
        storage: { kind: 'transient' },
        writers: [{ kind: 'scripts' }],
      },
    ],
    actions: [action],
    gestures: [],
    drawing: [
      { kind: 'rectangle', key: 's', props: { text: 'Запас', color: 'red' } },
      { kind: 'progressBar', key: 'b', props: {} },
      { kind: 'toggle', key: 't', props: {} },
    ],
    initialFrame: 'f',
    frames: [{ key: 'f', name: 'Вид', overrides: [{ shape: 's', props: { color: 'green' } }] }],
  },
};
const root = doc.root;
async function tagChanges(next: SceneDocument['root']) {
  const original = await load();
  const elements = replaceRustDrawing(original, original[1].key, next);
  return collectRustPositionEdits(doc, original, elements);
}
it('сохраняет порядок свойств и удаление с сохранением ключей', async () => {
  const fields = {
    ...tagFields(false),
    name: 'ST',
    label: 'Статус',
    gatewayName: 'STATE',
    relative: false,
    path: 'PLC.ST',
    valueType: 'string' as const,
    hasDefault: true,
    initial: '',
  };
  const added = changeComponentTag(root, { fields });
  const reordered = changeComponentTag(added, { key: fields.key, move: -1 });
  const saved = applyRustPositionEdits(doc, await tagChanges(reordered)).root;
  expect(saved.properties).toEqual([
    {
      name: 'ST',
      label: 'Статус',
      gatewayName: 'STATE',
      key: fields.key,
      tag: { absolute: 'PLC.ST' },
      valueType: 'string',
      default: '',
    },
    root.properties[0],
  ]);
  expect(changeComponentTag(saved, { key: fields.key, remove: true })).toEqual(root);
});
it('переименовывает тег в рисунке и кадре, защищает используемый тег', () => {
  const bound = editProperty(editProperty(root, 'b', { source: 'LEVEL' }), 's', {
    source: 'LEVEL',
  });
  bound.frames[0].overrides[0].props.text = 'Кадр {LEVEL}';
  const fields = tagFields(false, root.properties[0]);
  const changed = changeComponentTag(bound, { fields: { ...fields, name: 'Уровень' } });
  expect(changed.drawing[1].props.source).toBe('Уровень');
  expect(changed.drawing[0].props.text).toBe('Запас {Уровень}');
  expect(changed.frames[0].overrides[0].props.text).toBe('Кадр {Уровень}');
  expect(changed.properties[0].key).toBe('p');
  expect(() => changeComponentTag(bound, { key: 'p', remove: true })).toThrow(/привязку/);
  expect(() => changeComponentTag(bound, { fields: { ...fields, valueType: 'string' } })).toThrow(
    /Тип/,
  );
  expect(bound.drawing[1].props.source).toBe('LEVEL');
});
it('изменение только внутреннего тега попадает в сохранение и не затирает чужую правку', async () => {
  const fields = {
    ...tagFields(true, root.internalTags[0]),
    storage: 'computed' as const,
    formula: 'return true',
    archive: true,
    deadband: '0.2',
  };
  const changes = await tagChanges(changeComponentTag(root, { fields }));
  const saved = applyRustPositionEdits(doc, changes);
  expect(saved.root.internalTags[0]).toEqual({
    key: 'i',
    name: 'ready',
    valueType: 'bool',
    default: true,
    storage: { kind: 'computed', formula: 'return true' },
    writers: [],
    archive: { deadband: 0.2 },
  });
  const live = structuredClone(doc);
  live.root.internalTags[0].default = false;
  expect(() => applyRustPositionEdits(live, changes)).toThrow(/теги/);
});
it('проверяет имена, адреса, писателей и значения', () => {
  const fields = {
    ...tagFields(true),
    name: 'mode',
    storage: 'retained' as const,
    initial: '5',
    operator: true,
    level: '3',
    tasks: 'job',
    recipes: true,
    recipeNames: 'Milk',
  };
  expect(buildTag(root, fields)).toMatchObject({
    default: 5,
    storage: { kind: 'retained' },
    writers: [
      { kind: 'scripts' },
      { kind: 'operator', level: 3 },
      { kind: 'task', task: 'job' },
      { kind: 'recipes', recipes: ['Milk'] },
    ],
  });
  for (const patch of [
    { name: 'LEVEL' },
    { name: 'ready' },
    { name: 'x.y' },
    { level: '0' },
    { initial: '1.2' },
    { archive: true, deadband: '-1' },
    { tasks: 'x\nx' },
    { operator: false, scripts: false, recipes: false, tasks: '' },
  ])
    expect(() => buildTag(root, { ...fields, ...patch })).toThrow();
  const parent = {
    ...root,
    children: [{ component: { ...root, key: 'v', device: { relative: 'mode.child' } } }],
  };
  expect(() => buildTag(parent, fields)).toThrow(/занято/);
  expect(
    editProperty(root, 'b', { source: 'ST', tag: { path: 'ST', relative: true, valueType: 'int' } })
      .properties[1].tag,
  ).toEqual({ relative: 'ST' });
});
const load = () =>
  renderRustScene(doc, 1, async () => {
    throw Error();
  });
async function edits(key: string, ...ops: PropertyEdit[]) {
  const original = await load();
  const changed = ops.reduce((c, op) => editProperty(c, key, op), root);
  const elements = replaceRustDrawing(original, original[1].key, changed);
  return { elements, changes: collectRustPositionEdits(doc, original, elements) };
}

it('меняет текущий кадр и хранит исходную подстановку после перерисовки', async () => {
  const { changes, elements } = await edits(
    's',
    { style: { color: 'blue', opacity: 0.6 } },
    { source: 'LEVEL' },
  );
  expect(elements[2]).toMatchObject({ text: 'Запас 13', color: 'blue', opacity: 0.6 });
  const saved = applyRustPositionEdits(doc, changes).root;
  expect(saved.drawing[0].props).toEqual({ text: 'Запас {LEVEL}', color: 'red', opacity: 0.6 });
  expect(saved.frames[0].overrides[0].props.color).toBe('blue');
  expect(root.frames[0].overrides[0].props.color).toBe('green');
});
it('связывает внутренний тег и снимает привязку без удаления тега', async () => {
  const { changes, elements } = await edits('t', { source: 'ready' });
  expect(elements[4]).toMatchObject({ checked: true });
  const saved = applyRustPositionEdits(doc, changes).root;
  expect(saved.drawing[2].props.source).toBe('ready');
  const next = editProperty(saved, 't', { source: '' });
  expect(next.drawing[2].props).toEqual({});
  expect(next.internalTags).toEqual(root.internalTags);
  expect(() => editProperty(root, 'b', { source: 'ready' })).toThrow();
});
it('добавляет тег и источник одной правкой, отклоняет занятое имя и смену адреса', async () => {
  const tag = { path: 'BN1.CIP.P.ST', valueType: 'float' as const };
  const { changes } = await edits('b', { source: 'ST', tag });
  const saved = applyRustPositionEdits(doc, changes).root;
  expect(saved.properties[1]).toMatchObject({
    name: 'ST',
    tag: { absolute: tag.path },
    valueType: 'float',
  });
  expect(saved.drawing[1].props.source).toBe('ST');
  expect(() => editProperty(root, 'b', { source: 'LEVEL', tag })).toThrow();
  expect(() => editProperty(root, 'b', { source: 'X', tag: { ...tag, path: 'A..B' } })).toThrow();
  const live = structuredClone(doc);
  live.root.properties[0].tag = { absolute: 'other' };
  expect(() => applyRustPositionEdits(live, changes)).toThrow(/теги/);
});
it('сохраняет правку только событий и оставляет второй жест из свежей версии', async () => {
  const { changes } = await edits('s', {
    on: 'click',
    run: { kind: 'action', action: 'a', args: [{ name: 'n', value: 8 }] },
  });
  const live = structuredClone(doc);
  live.root.gestures.push({
    on: 'doubleClick',
    run: { kind: 'openScene', scene: 'Бак', args: [] },
  });
  const saved = applyRustPositionEdits(live, changes).root;
  expect(saved.gestures).toEqual([
    ...live.root.gestures,
    { on: 'click', run: { kind: 'action', action: 'a', args: [{ name: 'n', value: 8 }] } },
  ]);
  expect(editProperty(saved, 's', { on: 'click' }).gestures).toEqual(live.root.gestures);
  live.root.gestures.push({ on: 'click', run: { kind: 'menu' } });
  expect(() => applyRustPositionEdits(live, changes)).toThrow(/события/);
  expect(() =>
    editProperty(root, 's', { on: 'click', run: { kind: 'action', action: 'x' } }),
  ).toThrow();
});
it('отклоняет подмену источника при повторной записи', async () => {
  const { changes } = await edits('b', { source: 'LEVEL' });
  const live = structuredClone(doc);
  live.root.drawing[1].props.source = 'other';
  expect(() => applyRustPositionEdits(live, changes)).toThrow();
});
it('проверяет типы, диапазоны и уникальность параметров', () => {
  const args = [{ name: 'n', value: 3 }];
  expect(readGestureArgs(JSON.stringify(args), action)).toEqual(args);
  for (const value of [-1, 11, 0.5, '1', true])
    expect(() => readGestureArgs(JSON.stringify([{ name: 'n', value }]), action)).toThrow();
  expect(() => readGestureArgs(JSON.stringify([...args, ...args]), action)).toThrow();
  expect(() => readGestureArgs('wrong', action)).toThrow();
  expect(() => readGestureArgs('[{"param":"a","value":"x.y"}]', 'openScene')).toThrow();
  expect(readGestureArgs('[{"param":"a","value":"x"}]', 'openScene')).toHaveLength(1);
});
