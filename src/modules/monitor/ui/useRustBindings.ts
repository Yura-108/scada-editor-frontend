import { useEffect, useRef, useState } from 'react';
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
  return view?.root === root ? view : undefined;
}
