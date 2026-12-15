import type { WriteValue, WriteResults } from '@/shared/contracts/rust';
import { readBackendError } from '@/core/access';
import { monitorProject } from './rustMonitor';
import { uncertain } from '../model/rustActionChannel';

export async function writeValues(project: number, release: number, values: WriteValue[]) {
  const response = await fetch(monitorProject(project) + '/values/write', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ values }),
    redirect: 'error',
  }).catch(() => {
    throw new Error(uncertain);
  });
  if (!response.ok) {
    const detail = await readBackendError(response);
    throw new Error(response.status >= 500 ? detail + ' ' + uncertain : detail);
  }
  const body: WriteResults = await response.json().catch(() => null);
  if (body?.releaseNo !== release) throw new Error('Выпуск не совпадает. ' + uncertain);
  if (
    !Array.isArray(body.results) ||
    body.results.length !== values.length ||
    body.results.some((item, i) => item?.path !== values[i].path || typeof item.status !== 'string')
  )
    throw new Error(uncertain);
  return body.results;
}
