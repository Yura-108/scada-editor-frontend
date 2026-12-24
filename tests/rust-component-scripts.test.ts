import { it, expect } from 'vitest';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import {
  changeScript,
  scriptFields,
  argumentFields,
} from '@/modules/editor/lib/rustComponentScripts';
import { actionArguments } from '@/modules/editor/lib/rustGestureArgs';
import { editGesture } from '@/modules/editor/lib/rustProperties';
import {
  renderRustScene,
  replaceRustDrawing,
  collectRustPositionEdits,
  applyRustPositionEdits,
} from '@/core/scene';
const scene: SceneDocument = {
  v: 1,
  name: 'Line',
  params: [],
  canvas: { w: 800, h: 600 },
  root: {
    key: 'root',
    name: 'Root',
    place: { x: 0, y: 0, w: 800, h: 600 },
    children: [],
    links: [],
    properties: [],
    internalTags: [],
    bindings: [],
    actions: [],
    reactions: [],
    gestures: [],
    drawing: [],
    frames: [],
  },
};
const root = scene.root;
const action = {
  ...scriptFields('action'),
  name: 'Start',
  code: 'self.ST = args.n;',
  inMenu: true,
  level: '3',
  args: [{ ...argumentFields(), name: 'n', min: '0', max: '5' }],
};
const binding = {
  ...scriptFields('binding'),
  name: 'Show',
  code: 'const st = self.ST;',
  enabled: false,
  triggers: 'ST\n$parent.ST',
};
const reaction = {
  ...scriptFields('reaction'),
  name: 'Stop',
  code: 'self.ST = 0;',
  trigger: 'V11.ST',
  writes: 'ST',
  deadband: '0.3',
  fireOnStartup: true,
};
async function changes(next: typeof root) {
  const original = await renderRustScene(scene, 1, async () => {
    throw Error();
  });
  const elements = replaceRustDrawing(original, original[1].key, next);
  return collectRustPositionEdits(scene, original, elements);
}
it('сохраняет три вида скриптов и вызов нового действия без фигур', async () => {
  const edited = changeScript(changeScript(changeScript(root, action), binding), reaction);
  const next = editGesture(edited, { on: 'click', run: { kind: 'action', action: action.key } });
  const saved = applyRustPositionEdits(scene, await changes(next));
  expect(saved.root).toEqual(next);
  expect(saved.root.actions[0]).toMatchObject({
    level: 3,
    inMenu: true,
    args: [{ name: 'n', valueType: 'int', min: 0, max: 5 }],
  });
  expect(saved.root.bindings[0]).toMatchObject({ triggers: ['ST', '$parent.ST'], enabled: false });
  expect(saved.root.reactions[0]).toMatchObject({
    writes: ['ST'],
    deadband: 0.3,
    fireOnStartup: true,
  });
  expect(root.actions).toEqual([]);
});
it('переименовывает скрипты с прежним ключом и удаляет их', () => {
  for (const data of [binding, action, reaction]) {
    const created = changeScript(root, data);
    const renamed = changeScript(created, { ...data, name: 'New' });
    expect([...renamed.actions, ...renamed.bindings, ...renamed.reactions]).toMatchObject([
      { key: data.key, name: 'New' },
    ]);
    expect(changeScript(renamed, data, true)).toEqual(root);
  }
});
it('не затирает конкурентную правку скрипта или жеста', async () => {
  const edits = await changes(changeScript(root, action));
  expect(() =>
    applyRustPositionEdits(
      { ...scene, root: changeScript(root, { ...action, level: '6' }) },
      edits,
    ),
  ).toThrow(/скрипты/);
  const other = changeScript(root, binding);
  expect(applyRustPositionEdits({ ...scene, root: other }, edits).root.bindings).toEqual(
    other.bindings,
  );
});
it('проверяет вызовы по ключу, ссылку по имени и изменение диапазона', () => {
  const c = changeScript(root, action);
  const direct = editGesture(c, {
    on: 'click',
    run: { kind: 'action', action: action.key, args: [{ name: 'n', value: 3 }] },
  });
  expect(() => changeScript(direct, action, true)).toThrow(/отвяжите/);
  expect(() =>
    changeScript(direct, { ...action, args: [{ ...action.args[0], max: '1' }] }),
  ).toThrow(/параметры/);
  const click = editGesture(c, {
    on: 'click',
    run: { kind: 'script', code: "runAction('Start', {n: 2})" },
  });
  expect(() => changeScript(click, { ...action, name: 'Other' })).toThrow(/скрипте клика/);
});
it('отклоняет ошибки кода, путей и аргументов', () => {
  for (const data of [
    { ...action, code: 'return (' },
    { ...action, args: [...action.args, ...action.args] },
    { ...action, level: '11' },
    { ...reaction, writes: '' },
    { ...reaction, trigger: 'T..N' },
    { ...reaction, writes: 'Other' },
    { ...binding, triggers: 'A\nA' },
  ])
    expect(() => changeScript(root, data)).toThrow();
});
it('отличает пропуск от нуля, пустой строки и false', () => {
  const a = changeScript(root, action).actions[0];
  a.args.push({ name: 'b', valueType: 'bool' }, { name: 's', valueType: 'string' });
  expect(actionArguments(a, new Map())).toEqual([]);
  expect(
    actionArguments(
      a,
      new Map([
        ['n', '0'],
        ['b', 'false'],
        ['s', ''],
      ]),
    ),
  ).toEqual([
    { name: 'n', value: 0 },
    { name: 'b', value: false },
    { name: 's', value: '' },
  ]);
  expect(() => actionArguments(a, new Map([['n', '6']]))).toThrow();
});
