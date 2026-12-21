import { afterEach, expect, it, vi } from 'vitest';
import type { MonitorComponent, SceneEntry, SceneLink } from '@/shared/contracts/rust';
import { resolveSceneLink, scenePresses } from '@/modules/monitor/model/rustGestures';

const scene: SceneEntry = {
  id: 'runtime:2/a',
  scene: 2,
  name: 'Линия',
  args: { tank: 'T1', line: 'A' },
};
const link: SceneLink = {
  scene: 'Линия',
  args: [
    { param: 'line', value: 'A' },
    { param: 'tank', value: 'T1' },
  ],
};
it('выбирает точный экземпляр независимо от порядка параметров', () => {
  expect(
    resolveSceneLink([{ ...scene, id: 'b', args: { tank: 'T2', line: 'A' } }, scene], link),
  ).toBe(scene.id);
});
it('открывает схему без параметров', () => {
  expect(resolveSceneLink([{ ...scene, args: {} }], { ...link, args: [] })).toBe(scene.id);
});
it.each([
  { ...link, scene: 'линия' },
  { ...link, args: link.args.slice(0, 1) },
  { ...link, args: [...link.args, link.args[0]] },
  { ...link, args: [...link.args, { param: 'extra', value: 'extra' }] },
  { ...link, args: [link.args[0], { param: 'tank', value: 'T2' }] },
])('отклоняет несовпадающий набор %j', (target) => {
  expect(resolveSceneLink([scene], target)).toBeUndefined();
});
it('не выбирает первый из одинаковых экземпляров', () => {
  expect(resolveSceneLink([scene, { ...scene, id: 'b' }], link)).toBeUndefined();
});
const node: MonitorComponent = {
  id: 'pump1',
  key: 'p',
  name: 'Насос',
  place: { x: 0, y: 0, w: 1, h: 1 },
  actions: [],
  frames: [],
  properties: [],
  internalTags: [],
  bindings: [],
  children: [],
  reads: [],
  drawing: [],
  gestures: [
    { on: 'click', run: { kind: 'menu' } },
    { on: 'doubleClick', run: { kind: 'openScene', ...link } },
  ],
};
const point = { x: 22, y: 45 };
function setup() {
  vi.useFakeTimers();
  const fire = vi.fn();
  return { ...scenePresses(fire), fire };
}
afterEach(() => {
  vi.useRealTimers();
});
it.each([true, false])('двойное нажатие отменяет одиночное, касание %s', (touch) => {
  const { press, fire } = setup();
  press(node, touch, point);
  vi.advanceTimersByTime(180);
  press(node, touch, point);
  vi.advanceTimersByTime(600);
  expect(fire.mock.calls).toEqual([[node, 'doubleClick', point]]);
});
it('различает устройства ввода и экземпляры', () => {
  const { press, fire } = setup();
  const other = { ...node, id: 'pump2' };
  press(node, false, point);
  press(other, false, point);
  press(other, true, point);
  expect(fire).not.toHaveBeenCalled();
  vi.advanceTimersByTime(400);
  expect(fire.mock.calls).toEqual([[other, 'click', point]]);
});
it('не переносит таймер на другую схему', () => {
  const { press, cancel, fire } = setup();
  press(node, false, point);
  cancel();
  vi.advanceTimersByTime(500);
  expect(fire).not.toHaveBeenCalled();
});
it('срабатывает сразу при единственном одиночном жесте', () => {
  const { press, fire } = setup();
  const single = { ...node, gestures: node.gestures.slice(0, 1) };
  press(single, false, point);
  expect(fire.mock.calls).toEqual([[single, 'click', point]]);
});
it('не заменяет двойной жест одинарным', () => {
  const { press, fire } = setup();
  const double = { ...node, gestures: node.gestures.slice(1) };
  press(double, true, point);
  vi.advanceTimersByTime(500);
  expect(fire).not.toHaveBeenCalled();
  press(double, true, point);
  press(double, true, point);
  expect(fire.mock.calls).toEqual([[double, 'doubleClick', point]]);
});
