import { useCallback, useEffect, useRef, useState } from 'react';
import { monitorBindings, type BindingView } from '../model/rustBindings';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';
import type { TagFrame } from '@/shared/contracts/rust/TagFrame';

export function useRustBindings(
  root: MonitorComponent | undefined,
  values: ReadonlyMap<string, TagFrame>,
) {
  const [view, setView] = useState<BindingView & { root: typeof root }>();
  const bindings = useRef<ReturnType<typeof monitorBindings> | null>(null);
  useEffect(() => {
    if (!root) return;
    const engine = monitorBindings(root, (result) => setView({ ...result, root }));
    bindings.current = engine;
    return () => {
      engine.dispose();
      bindings.current = null;
    };
  }, [root]);
  useEffect(() => {
    bindings.current?.update(values);
  }, [root, values]);
  const click = useCallback<ReturnType<typeof monitorBindings>['click']>((node, code, reply) => {
    if (!bindings.current) return reply(null, 'Схема ещё загружается.');
    bindings.current.click(node, code, reply);
  }, []);
  return { active: view?.root === root ? view : undefined, click };
}
