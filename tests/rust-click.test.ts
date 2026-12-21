import { expect, it } from 'vitest';
import { evaluateClick } from '@/core/runtime/sandbox/rustClick';
import { clickResult } from '@/modules/monitor/model/rustClick';
import type { MonitorComponent } from '@/shared/contracts/rust';

const node: MonitorComponent = {
  id: 'pump1',
  key: 'p',
  name: 'Насос',
  place: { x: 0, y: 0, w: 1, h: 1 },
  properties: [],
  internalTags: [],
  bindings: [],
  children: [],
  drawing: [],
  frames: [],
  gestures: [],
  reads: [
    { root: 'self', segments: ['ST'], path: 'p' },
    { root: 'project', segments: ['Line'], path: 'q' },
  ],
  actions: [
    {
      key: 'a',
      id: 'runtime:1',
      name: 'Пуск',
      level: 4,
      inMenu: false,
      args: [
        { name: 'n', valueType: 'int', min: 0, max: 10 },
        { name: 'ok', valueType: 'bool' },
      ],
    },
  ],
};
function run(code: string) {
  return clickResult(
    node,
    evaluateClick({
      code,
      devices: ['P1'],
      reads: node.reads,
      inputs: [
        { quality: 'good', value: 2 },
        { quality: 'good', value: 'A' },
      ],
    }),
  );
}
it('использует собственное действие по имени и оставляет недостающие аргументы форме', () => {
  expect(run("if(self.$quality('ST')==='good')runAction('Пуск',{n:self.ST+1})")).toMatchObject({
    kind: 'action',
    choice: { action: { id: 'runtime:1' }, args: [{ name: 'n', value: 3 }] },
  });
});
it('собирает ссылку на сцену с параметрами', () => {
  expect(run("openScene('Линия',{line:project.Line})")).toEqual({
    kind: 'scene',
    link: { scene: 'Линия', args: [{ param: 'line', value: 'A' }] },
  });
});
it('сохраняет подписи и аргументы меню на момент запроса', () => {
  expect(
    run(
      "const args={n:1};showMenu([{label:self.$device+': '+self.ST,action:'Пуск',args}]);args.n=9",
    ),
  ).toMatchObject({
    kind: 'menu',
    items: [{ label: 'P1: 2', choice: { args: [{ name: 'n', value: 1 }] } }],
  });
});
it('допускает 32 пункта и отсутствие вызова', () => {
  expect(run("showMenu(Array(32).fill({label:'a',action:'Пуск'}))")?.kind).toBe('menu');
  expect(run("if(false)runAction('Пуск')")).toBeNull();
});
it.each([
  'self.ST=3',
  "project.Line='X'",
  "runAction('Пуск'); throw Error()",
  "runAction('Пуск');try{openScene('A')}catch{}",
  "runAction('Нет')",
  "runAction('Пуск',{x:1})",
  "runAction('Пуск',{n:'2'})",
  "runAction('Пуск',{n:-1})",
  "runAction('Пуск',{n:2.5})",
  "runAction('Пуск',{n:NaN})",
  "runAction('Пуск',{ok:'true'})",
  "openScene('Сцена',{line:1})",
  'showMenu([])',
  "showMenu([{action:'Пуск',label:1}])",
  "showMenu(Array(33).fill({label:'a',action:'Пуск'}))",
  "showMenu([{label:'a',action:'Пуск',args:{n:11}}])",
])('отклоняет запрос %s', (code) => expect(() => run(code)).toThrow());
