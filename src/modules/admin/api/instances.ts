import { errorTextFromBody } from '@/core/access';
import { normalizeProjectList } from '@/core/project';
import type {
  CreateInstance,
  UpdateInstance,
  AssignTopic,
  InstanceList,
} from '@/shared/contracts/rust';

const base = '/api/runtime/instances';
export class CoverageError extends Error {
  constructor(readonly paths: string[]) {
    super('Префиксы топиков не покрывают пути prod-выпуска');
  }
}
async function request(url: string, method = 'GET', data?: unknown) {
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    ...(data === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  });
  if (!response.ok) {
    const raw = await response.text();
    let problem;
    try {
      problem = JSON.parse(raw);
    } catch {
      /* Ответ шлюза без JSON. */
    }
    if (problem?.code === 'paths_uncovered' && Array.isArray(problem.uncoveredPaths))
      throw new CoverageError(problem.uncoveredPaths.filter((p: unknown) => typeof p === 'string'));
    throw new Error(errorTextFromBody(response.status, raw));
  }
  return response;
}
export async function listInstances() {
  const { instances } = (await (await request(base)).json()) as InstanceList;
  if (
    !Array.isArray(instances) ||
    instances.some(
      (i) =>
        typeof i?.id !== 'string' ||
        !Array.isArray(i.projects) ||
        !Array.isArray(i.topics) ||
        !Array.isArray(i.leases),
    )
  )
    throw new Error('Некорректный реестр runtime');
  return instances;
}
export async function listRuntimeProjects() {
  const body = await (await request('/api/editor/projects')).json();
  if (!Array.isArray(body?.items)) throw new Error('Не удалось прочитать список проектов');
  return normalizeProjectList(body);
}
export type Change =
  | { kind: 'create'; data: CreateInstance }
  | { kind: 'edit'; id: string; data: UpdateInstance }
  | { kind: 'delete'; id: string }
  | { kind: 'project'; id: string; project: number; assign: boolean }
  | { kind: 'topic'; id: string; name: string; data?: AssignTopic };
export async function applyChange(change: Change) {
  if (change.kind === 'create') return request(base, 'POST', change.data);
  const root = base + '/' + encodeURIComponent(change.id);
  switch (change.kind) {
    case 'edit':
      return request(root, 'PUT', change.data);
    case 'delete':
      return request(root, 'DELETE');
    case 'project':
      return request(root + '/projects/' + change.project, change.assign ? 'PUT' : 'DELETE');
    case 'topic':
      return request(
        root + '/topics/' + encodeURIComponent(change.name),
        change.data ? 'PUT' : 'DELETE',
        change.data,
      );
  }
}
