import { afterEach, expect, it, vi } from 'vitest';
import type { BindingJob } from '@/core/runtime';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';
import { monitorBindings, type BindingView } from '@/modules/monitor/model/rustBindings';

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
class FakeWorker {
  static all: FakeWorker[] = [];
  constructor() {
    FakeWorker.all.push(this);
  }
  terminate = vi.fn();
  postMessage = vi.fn<(jobs: BindingJob[]) => void>();
  onmessage!: (event: { data: unknown }) => void;
  send(data: unknown) {
    this.onmessage({ data });
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function setup() {
  vi.useFakeTimers();
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
  const binding = { key: 'b', name: 'b', enabled: true, code: "setState('B')", triggers: ['q'] };
  const node: MonitorComponent = {
    id: 'child',
    key: 'c',
    name: 'Тест',
    place: { x: 0, y: 0, w: 1, h: 1 },
    properties: [],
    internalTags: [],
    actions: [],
    drawing: [],
    children: [],
    gestures: [{ on: 'click', run: { kind: 'script', code: '' } }],
    frames: [{ key: 'f', name: 'B', overrides: [] }],
    reads: job.reads,
    bindings: [binding, { ...binding, key: 'off', enabled: false }],
  };
  const publish = vi.fn<(view: BindingView) => void>();
  const engine = monitorBindings(
    { ...node, id: 'root', bindings: [{ ...binding, triggers: [] }], children: [node] },
    publish,
  );
  const update = (p: number, quality: 'good' | 'bad', q = 1) =>
    engine.update(
      new Map([
        ['p', { path: 'p', value: p, quality }],
        ['q', { path: 'q', value: q, quality: 'good' }],
      ]),
    );
  update(1, 'good');
  const worker = FakeWorker.all[0];
  worker.send('ready');
  return { node, update, worker, publish, engine };
}
it('фильтрует триггеры и сохраняет последнее хорошее значение', () => {
  const { update, worker } = setup();
  expect(worker.postMessage.mock.calls[0][0]).toHaveLength(2);
  worker.send({});
  worker.send({});
  update(1, 'good');
  update(20, 'bad');
  expect(worker.postMessage).toHaveBeenCalledTimes(1);
  update(20, 'bad', 2);
  expect(worker.postMessage.mock.calls[1][0][1].inputs[0]).toEqual({ value: 1, quality: 'bad' });
  worker.send({});
  worker.send({});
  update(1, 'good', 2);
  expect(worker.postMessage.mock.calls[2][0]).toHaveLength(1);
});
it('ограничивает очередь и не принимает неизвестный кадр', () => {
  const { update, worker, publish } = setup();
  update(2, 'good');
  update(3, 'good');
  worker.send({ frame: 'unknown' });
  worker.send({ frame: 'B' });
  expect(publish.mock.calls[0][0].frames).toEqual(new Map([['child', 'f']]));
  expect(publish.mock.calls[0][0].warning).toBeTruthy();
  expect(worker.postMessage.mock.calls[1][0][0].inputs[0].value).toBe(3);
});
it('останавливает зависший воркер, продолжает очередь и отклоняет старые ответы', () => {
  const { worker, publish, engine, update } = setup();
  vi.advanceTimersByTime(200);
  expect(worker.terminate).toHaveBeenCalledOnce();
  const next = FakeWorker.all[1];
  next.send('ready');
  expect(next.postMessage.mock.calls[0][0]).toHaveLength(1);
  worker.send({ frame: 'B' });
  next.send({ frame: 'B' });
  expect(publish.mock.calls[1][0].frames).toEqual(new Map([['child', 'f']]));
  update(2, 'good', 2);
  engine.dispose();
  next.send({});
  vi.advanceTimersByTime(1000);
  expect(publish).toHaveBeenCalledTimes(2);
  expect(next.terminate).toHaveBeenCalledOnce();
});

it('сохраняет снимок клика до конца пачки и продолжает привязки после таймаута', () => {
  const { node, engine, worker, update } = setup();
  const reply = vi.fn();
  engine.click(node, 'while(true){}', reply);
  update(9, 'good');
  worker.send({});
  worker.send({});
  expect(worker.postMessage.mock.calls[1][0]).toMatchObject({
    inputs: job.inputs.map((_, i) => expect.objectContaining(i === 0 ? { value: 1 } : {})),
  });
  vi.advanceTimersByTime(999);
  expect(reply).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(reply).toHaveBeenCalledWith(null, expect.stringContaining('1 с'));
  expect(worker.terminate).toHaveBeenCalledOnce();
  const next = FakeWorker.all[1];
  next.send('ready');
  expect(next.postMessage.mock.calls[0][0][0].inputs[0].value).toBe(9);
  worker.send({ kind: 'action' });
  expect(reply).toHaveBeenCalledOnce();
});
it('не принимает ответ клика после выхода из схемы', () => {
  const { node, engine, worker } = setup();
  worker.send({});
  worker.send({});
  const reply = vi.fn();
  engine.click(node, 'openScene("A")', reply);
  engine.dispose();
  worker.send({ kind: 'scene' });
  expect(reply).not.toHaveBeenCalled();
});
