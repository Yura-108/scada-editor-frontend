import type { BindingJob, BindingReply } from '@/core/runtime';
import { BINDING_TIMEOUT_MS } from '@/shared/contracts/rust/constants';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';
import type { TagFrame } from '@/shared/contracts/rust/TagFrame';

type Values = ReadonlyMap<string, TagFrame>;
export type BindingView = { frames: ReadonlyMap<string, string>; warning?: string };
type Task = {
  node: MonitorComponent;
  devices: (string | null)[];
  code: string;
  triggers: Set<string>;
};

export function monitorBindings(root: MonitorComponent, publish: (view: BindingView) => void) {
  const tasks: Task[] = [];
  const fallback = new Map<string, TagFrame['value']>();
  function visit(node: MonitorComponent, parents: Task['devices']) {
    const devices = [node.device ?? null, ...parents];
    const tags = [...node.properties, ...node.internalTags];
    for (const { path, valueType } of tags)
      fallback.set(path, valueType === 'bool' ? false : valueType === 'string' ? '' : 0);
    const local = [...tags, ...node.reads].map(({ path }) => path);
    for (const { enabled, triggers, code } of node.bindings)
      if (enabled)
        tasks.push({ node, devices, code, triggers: new Set(triggers.length ? triggers : local) });
    node.children.forEach((child) => visit(child, devices));
  }
  visit(root, []);

  let values: Values = new Map();
  const lastGood = new Map<string, TagFrame['value']>();
  const frames = new Map<string, string>();
  const failed = new Set<Task>();
  const blocked = new Set<Task>();
  const pending = new Set<Task>();
  let batch: Task[] = [];
  let index = 0;
  let worker: Worker | undefined;
  let ready = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  function notify() {
    const warning = blocked.size
      ? 'Привязка превысила лимит 200 мс и отключена до перезагрузки схемы.'
      : failed.size
        ? 'Ошибка привязки или неизвестный кадр.'
        : undefined;
    publish({ frames: new Map(frames), warning });
  }
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker = undefined;
    ready = false;
  }
  function unavailable() {
    stop();
    stopped = true;
    publish({ frames: new Map(), warning: 'Не удалось запустить привязки.' });
  }
  function timeout() {
    stop();
    // Уже полученные ответы сохраняем. Зависший скрипт не должен остановить остальные.
    const task = batch[index++];
    blocked.add(task);
    frames.delete(task.node.id);
    for (; index < batch.length; index++) pending.add(batch[index]);
    notify();
    dispatch();
  }
  function receive(reply: BindingReply) {
    const task = batch[index++];
    const { node } = task;
    const frame = node.frames.find((f) => f.name === reply.frame);
    if (reply.failed || (reply.frame !== undefined && !frame)) {
      failed.add(task);
      frames.delete(node.id);
    } else {
      failed.delete(task);
      if (frame) frames.set(node.id, frame.key);
    }
    if (index === batch.length) {
      clearTimeout(timer);
      notify();
      dispatch();
    }
  }
  function start() {
    try {
      const current = new Worker('/sandbox/rust.js');
      worker = current;
      timer = setTimeout(unavailable, 10000);
      current.onerror = () => {
        if (worker === current) unavailable();
      };
      current.onmessage = ({ data }) => {
        if (worker !== current) return;
        if (!ready && data === 'ready') {
          clearTimeout(timer);
          ready = true;
          dispatch();
        } else if (ready && index < batch.length) receive(data);
      };
    } catch {
      unavailable();
    }
  }
  function dispatch() {
    if (stopped || index < batch.length || !pending.size) return;
    if (!worker) return start();
    if (!ready) return;
    batch = tasks.filter((task) => pending.has(task) && !blocked.has(task));
    pending.clear();
    index = 0;
    if (!batch.length) return;
    const jobs: BindingJob[] = batch.map(({ node, code, devices }) => ({
      code,
      devices,
      reads: node.reads,
      inputs: node.reads.map(({ path }) => {
        const tag = values.get(path);
        return {
          quality: tag?.value != null ? tag.quality : 'bad',
          value: lastGood.get(path) ?? fallback.get(path) ?? null,
        };
      }),
    }));
    timer = setTimeout(timeout, BINDING_TIMEOUT_MS);
    worker.postMessage(jobs);
  }
  return {
    update(next: Values) {
      if (stopped || !tasks.length) return;
      const changed = new Set<string>();
      for (const [path, tag] of next) {
        if (tag.quality !== 'good' || tag.value === null) continue;
        const old = values.get(path);
        if (old?.quality !== 'good' || old.value !== tag.value) changed.add(path);
        lastGood.set(path, tag.value);
      }
      values = next;
      for (const task of tasks) {
        if (blocked.has(task)) continue;
        for (const path of task.triggers)
          if (changed.has(path)) {
            pending.add(task);
            break;
          }
      }
      dispatch();
    },
    dispose() {
      stopped = true;
      stop();
    },
  };
}
