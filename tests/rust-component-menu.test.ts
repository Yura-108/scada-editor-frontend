import { expect, it } from 'vitest';
import type { MonitorComponent } from '@/shared/contracts/rust';
import { componentAt, sceneWrites } from '@/modules/monitor/model/rustComponentMenu';

function component(id: string, children: MonitorComponent[] = []): MonitorComponent {
  return {
    id,
    key: id,
    name: 'Насос',
    children,
    place: { x: 0, y: 0, w: 40, h: 20 },
    actions: [],
    gestures: [],
    bindings: [],
    properties: [],
    internalTags: [],
    reads: [],
    frames: [],
    drawing: [],
  };
}
it('учитывает смещение и поворот каждого предка', () => {
  const child = component('child');
  child.place = { x: 10, y: 15, w: 10, h: 5, rotation: -90 };
  const root = component('root', [child]);
  root.place = { x: 100, y: 50, w: 40, h: 20, rotation: 90 };
  expect(componentAt(root, { x: 90, y: 62 })).toBe(child);
  expect(componentAt(root, { x: 90, y: 68 })).toBe(root);
  expect(componentAt(root, { x: 110, y: 62 })).toBeUndefined();
});
it('выбирает верхний экземпляр по слою и порядку без изменения исходной сцены', () => {
  const a = component('a'),
    b = component('b');
  const root = component('root', [a, b]);
  expect(componentAt(root, { x: 0, y: 0 })).toBe(b);
  a.zIndex = 1;
  expect(componentAt(root, { x: 0, y: 0 })).toBe(a);
  expect(root.children[0]).toBe(a);
  expect(componentAt(root, { x: 40, y: 1 })).toBeUndefined();
});
it('сохраняет отдельные пути экземпляров, исключает вычисляемые и закрытые теги', () => {
  const a = component('a'),
    b = component('b'),
    root = component('root', [a, b]);
  for (const node of [a, b]) {
    const tag = { key: 's', name: 'SP', valueType: 'int' as const, path: node.id + '.SP' };
    node.internalTags = [
      { ...tag, operatorLevel: 5 },
      { ...tag, key: 't', name: 'T', path: 'T' },
    ];
    node.properties = [
      { ...tag, path: 'PLC', label: 'Давление' },
      { ...tag, path: 'PLC', label: 'Давление' },
    ];
  }
  expect(sceneWrites(root, 4).size).toBe(0);
  const map = sceneWrites(root, 5);
  expect(map.has(root)).toBe(false);
  expect(map.get(a)?.map((f) => f.name)).toEqual(['a.SP']);
  expect(map.get(b)?.map((f) => f.name)).toEqual(['b.SP']);
  expect(sceneWrites(root, 9).get(a)).toEqual([
    { name: 'PLC', label: 'Давление', valueType: 'int' },
    { name: 'a.SP', label: 'SP', valueType: 'int' },
  ]);
});
