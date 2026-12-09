import { PROBLEM_TYPE_PREFIX } from '@/shared/contracts/rust/constants';

export function rustProblemOf(body: unknown): (Record<string, unknown> & { code: string }) | null {
  if (!body || typeof body !== 'object') return null;
  const problem = body as Record<string, unknown>;
  const { code, type } = problem;
  if (typeof code !== 'string' || !code || type !== `${PROBLEM_TYPE_PREFIX}${code}`) return null;
  return problem as Record<string, unknown> & { code: string };
}
