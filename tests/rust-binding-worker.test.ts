import { expect, it } from 'vitest';
import { createEvaluator, type BindingJob } from '@/core/runtime/sandbox/rustBinding';
const job: BindingJob = {
  code: '',
  devices: ['Tank', 'Line'],
  reads: [
    { root: 'self', segments: ['V11', 'ST'], path: 'p' },
    { root: 'self', segments: ['$parent', 'ok'], path: 'q' },
    { root: 'project', segments: ['CIP.V101', 'ST'], path: 'r' },
  ],
  inputs: [
    { quality: 'bad', value: 1 },
    { quality: 'good', value: false },
    { quality: 'good', value: 'on' },
  ],
};
it('восстанавливает пути, качество и устройства, выбирает последнее имя', () => {
  const run = createEvaluator();
  expect(
    run({
      ...job,
      code: `
    setState('A')
    if(self.V11.ST===1 && self.$quality('V11.ST')==='bad'
      && self.$device==='Tank' && self.$parent.$device==='Line' && self.$parent.ok===false
      && self.$parent.$quality('ok')==='good' && project['CIP.V101'].ST==='on')setState('B')
  `,
    }),
  ).toEqual({ frame: 'B' });
});
it.each(['self.V11.ST=2', 'project["CIP.V101"].ST=2', 'self.Y=5', 'if(', 'setState(1)'])(
  'изолирует ошибку %s',
  (code) => {
    const run = createEvaluator();
    expect(run({ ...job, code })).toEqual({ failed: true });
    expect(run({ ...job, code: "if(self.V11.ST===1)setState('B')" })).toEqual({ frame: 'B' });
  },
);
