import type { MonitorRead } from '@/shared/contracts/rust/MonitorRead';
import type { TagFrame } from '@/shared/contracts/rust/TagFrame';

export type BindingJob = {
  code: string;
  devices: (string | null)[];
  reads: MonitorRead[];
  inputs: Pick<TagFrame, 'value' | 'quality'>[];
};
export type BindingReply = { frame?: string; failed?: boolean };

type Scope = Record<string, unknown>;

// Собираем только объявленные выпуском пути. Сегмент с точкой остаётся одним ключом.
export function scopeTree({ devices, reads, inputs }: BindingJob) {
  const scopes: Scope[] = [];
  function branch(): Scope {
    const scope = Object.create(null);
    scopes.push(scope);
    return scope;
  }
  const project = branch();
  const self = branch();
  let parent = self;
  devices.forEach((device, depth) => {
    if (depth) parent = parent.$parent = branch();
    parent.$device = device;
  });
  const qualities = new Map<Scope, Map<string, string>>();
  for (const scope of scopes.slice(1)) {
    const map = new Map<string, string>();
    qualities.set(scope, map);
    scope.$quality = (path: string) => map.get(path) ?? 'bad';
  }
  reads.forEach(({ root, segments }, i) => {
    let cursor = root === 'self' ? self : project;
    const input = inputs[i];
    for (let j = 0; j < segments.length; j++) {
      const key = segments[j];
      qualities.get(cursor)?.set(segments.slice(j).join('.'), input.quality);
      if (j === segments.length - 1) {
        cursor[key] = input.value;
      } else {
        cursor = (cursor[key] ??= branch()) as Scope;
      }
    }
  });
  scopes.forEach(Object.freeze);
  return { self, project };
}

export function createEvaluator() {
  type Run = (self: Scope, project: Scope, setState: (name: string) => void) => void;
  const compiled = new Map<string, Run>();
  return (job: BindingJob): BindingReply => {
    try {
      let run = compiled.get(job.code);
      if (!run) {
        run = new Function('self', 'project', 'setState', '"use strict";\n' + job.code) as Run;
        compiled.set(job.code, run);
      }
      const { self, project } = scopeTree(job);
      let frame: string | undefined;
      run(self, project, (name) => {
        if (typeof name !== 'string') throw new TypeError();
        frame = name;
      });
      return { frame };
    } catch {
      return { failed: true };
    }
  };
}
