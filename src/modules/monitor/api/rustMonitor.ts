import { z } from 'zod';
import { readBackendError } from '@/core/access';
import { normalizeProjectList } from '@/core/project';
import { RELEASE_VERSION_HEADER, RUNTIME_WS_PREFIX } from '@/shared/contracts/rust/constants';
import type { MonitorSceneList } from '@/shared/contracts/rust/MonitorSceneList';
import type { MonitorScene } from '@/shared/contracts/rust/MonitorScene';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';
import type { SessionCreated } from '@/shared/contracts/rust/SessionCreated';
import { monitorSessionId } from '@/shared/api/rustMonitorSession';

const project = (id: number) => '/api/runtime/rust/projects/' + id;
export class MonitorFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly delay: number,
  ) {
    super(message);
  }
}

async function request(path: string, method = 'GET', signal?: AbortSignal) {
  const response = await fetch(path, { method, signal, cache: 'no-store' });
  if (!response.ok) {
    const delay = Number(response.headers.get('Retry-After'));
    throw new MonitorFailure(
      response.status,
      await readBackendError(response),
      Number.isFinite(delay) ? delay * 1000 : 0,
    );
  }
  return response;
}
export { request as monitorRequest, project as monitorProject };
export async function monitorProjects() {
  const response = await request('/api/editor/projects');
  return normalizeProjectList(await response.json());
}
const id = z.string().min(1);
const entry = z.object({
  id,
  scene: z.int().positive(),
  name: z.string(),
  args: z.record(z.string(), z.string()),
});
const list: z.ZodType<MonitorSceneList> = z.object({
  releaseNo: z.int().positive(),
  scenes: z.array(entry),
});
export function checkRelease(response: Response, release: number) {
  if (response.headers.get(RELEASE_VERSION_HEADER) !== String(release))
    throw new Error('Выпуск изменился. Ожидание синхронизации.');
}
export async function replayScenes(projectId: number, signal: AbortSignal) {
  const response = await request(project(projectId) + '/scenes', 'GET', signal);
  const data = list.safeParse(await response.json());
  if (!data.success) throw new Error('Неверный список схем выпуска');
  checkRelease(response, data.data.releaseNo);
  return data.data;
}
export async function monitorScenes(projectId: number, release: number, signal?: AbortSignal) {
  const response = await request(project(projectId) + '/scenes', 'GET', signal);
  checkRelease(response, release);
  const data = list.safeParse(await response.json());
  if (!data.success || data.data.releaseNo !== release)
    throw new Error('Список схем не соответствует выпуску');
  return data.data.scenes;
}
function validateComponent(node: MonitorComponent) {
  if (
    !node?.place ||
    ![
      node.actions,
      node.drawing,
      node.frames,
      node.children,
      node.properties,
      node.internalTags,
      node.reads,
      node.bindings,
    ].every(Array.isArray)
  )
    throw new Error('Некорректный компонент схемы');
  for (const child of node.children) validateComponent(child);
}
export async function monitorScene(
  projectId: number,
  release: number,
  sceneId: string,
  signal?: AbortSignal,
) {
  const response = await request(
    project(projectId) + '/scene?' + new URLSearchParams({ sceneId }),
    'GET',
    signal,
  );
  checkRelease(response, release);
  const data: MonitorScene = await response.json();
  if (
    data?.id !== sceneId ||
    !Number.isFinite(data.canvas?.w) ||
    !Number.isFinite(data.canvas?.h) ||
    data.canvas.w <= 0 ||
    data.canvas.h <= 0
  )
    throw new Error('Некорректная схема выпуска');
  validateComponent(data.root);
  return data;
}
export async function openMonitorSession(projectId: number) {
  const response = await request(project(projectId) + '/sessions', 'POST');
  const data: SessionCreated = await response.json();
  if (
    !monitorSessionId.test(data?.sessionId) ||
    data.wsPath !== `${RUNTIME_WS_PREFIX}/${data.sessionId.split('.')[0]}/${data.sessionId}` ||
    !Number.isSafeInteger(data.releaseNo) ||
    data.releaseNo < 1
  )
    throw new Error('Некорректный сеанс монитора');
  return data;
}
export async function monitorTicket() {
  const response = await request('/api/auth/ws-ticket', 'POST');
  const data = await response.json();
  if (typeof data?.ticket !== 'string' || !data.ticket) throw new Error('Нет билета подключения');
  return data.ticket as string;
}
export function closeMonitorSession(sessionId: string) {
  void fetch('/api/runtime/rust/sessions/' + sessionId, {
    method: 'DELETE',
    keepalive: true,
  }).catch(() => undefined);
}
