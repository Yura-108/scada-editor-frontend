import { z } from 'zod';
import { errorTextFromJson } from '@/core/access';
import { rustProblemOf } from '@/shared/api/rustProblem';
import type { ReleaseSummary } from '@/shared/contracts/rust/ReleaseSummary';
import type { ProjectRuntime } from '@/shared/contracts/rust/ProjectRuntime';
import type { SetProd } from '@/shared/contracts/rust/SetProd';
import type { SetInOperation } from '@/shared/contracts/rust/SetInOperation';
import type { CreateRelease } from '@/shared/contracts/rust/CreateRelease';

const number = z.int().positive();
const release: z.ZodType<ReleaseSummary> = z.object({
  releaseNo: number,
  createdAt: z.string(),
  author: z.string(),
  comment: z.string().optional(),
  digest: z.string(),
  kid: z.string(),
  format: z.string(),
  warnings: z.int().nonnegative(),
});
const optional = z.string().optional();
const issues = z.array(
  z.object({
    severity: z.enum(['error', 'warning']),
    code: z.string(),
    detail: z.string(),
    scene: optional,
    component: optional,
    field: optional,
    path: optional,
  }),
);
export type Issues = z.infer<typeof issues>;
const runtime: z.ZodType<ProjectRuntime> = z.object({
  inOperation: z.boolean(),
  prodReleaseNo: number.optional(),
});

export class RejectedRelease extends Error {
  constructor(readonly issues: Issues) {
    super('Выпуск отклонён. Исправьте ошибки и повторите проверку.');
  }
}

async function request<T>(
  projectId: number,
  path: string,
  schema: z.ZodType<T>,
  body?: CreateRelease | SetProd | SetInOperation,
) {
  const response = await fetch(
    `/api/editor/projects/${projectId}/${path}`,
    body
      ? {
          method: path === 'releases' ? 'POST' : 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  );
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const problem = rustProblemOf(data);
    if (response.status === 422 && problem?.code === 'release_rejected') {
      const report = issues.safeParse(problem.issues);
      if (report.success) throw new RejectedRelease(report.data);
    }
    if (response.status === 409) {
      if (problem?.detail === 'no_prod_release') throw new Error('Сначала назначьте prod-выпуск.');
      if (problem?.detail === 'release_key_revoked')
        throw new Error('Ключ подписи выпуска отозван. Выберите другой выпуск.');
    }
    throw new Error(errorTextFromJson(response.status, data));
  }
  const result = schema.safeParse(data);
  if (!result.success) throw new Error('Некорректный ответ сервера. Обновите данные проекта.');
  return result.data;
}

export const releaseList = (id: number) =>
  request(id, 'releases', z.object({ releases: z.array(release) }));
export const releaseDetails = (id: number, no: number) =>
  request(id, 'releases/' + no, z.object({ release, issues }));
export const publish = (id: number, comment: string) =>
  request(id, 'releases', z.object({ release, unchanged: z.boolean(), warnings: issues }), {
    comment,
  });
export const runtimeInfo = (id: number) => request(id, 'runtime', runtime);
export const changeRuntime = (id: number, change: SetProd | SetInOperation) =>
  request(id, 'releaseNo' in change ? 'runtime/prod' : 'runtime', runtime, change);
