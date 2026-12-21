import { MENU_ITEMS_MAX } from '@/shared/contracts/rust/constants';
import { scopeTree, type BindingJob } from './rustBinding';

// Страница проверит результат по текущему выпуску. Воркер не знает идентификаторов
// действий и не имеет канала отправки команд.
export function evaluateClick(job: BindingJob): unknown {
  let request: unknown = null;
  let calls = 0;
  function ask(value: unknown) {
    if (++calls !== 1) throw new Error();
    request = structuredClone(value);
  }
  try {
    const { self, project } = scopeTree(job);
    const run = new Function(
      'self',
      'project',
      'runAction',
      'openScene',
      'showMenu',
      '"use strict";\n' + job.code,
    );
    run(
      self,
      project,
      (action: unknown, args: unknown = {}) => ask({ kind: 'action', action, args }),
      (scene: unknown, params: unknown = {}) => ask({ kind: 'scene', scene, params }),
      (items: unknown) => {
        if (!Array.isArray(items) || items.length > MENU_ITEMS_MAX) {
          calls = 2;
          throw new Error();
        }
        ask({ kind: 'menu', items });
      },
    );
    if (calls > 1 || (calls === 1 && !request)) return { failed: true };
    return request;
  } catch {
    return { failed: true };
  }
}
