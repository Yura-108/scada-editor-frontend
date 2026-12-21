import type { GestureKind, MonitorComponent, SceneEntry, SceneLink } from '@/shared/contracts/rust';

// Список выпуска уже содержит все раскрытые экземпляры. При неполной или
// неоднозначной ссылке нельзя выбирать первый попавшийся объект.
export function resolveSceneLink(scenes: readonly SceneEntry[], link: SceneLink) {
  if (!Array.isArray(link.args) || !link.scene) return;
  const params = new Map<string, string>();
  for (const arg of link.args) {
    if (!arg?.param || typeof arg.value !== 'string' || params.has(arg.param)) return;
    params.set(arg.param, arg.value);
  }
  const matches = scenes.filter(
    (entry) =>
      entry.name === link.scene &&
      Object.keys(entry.args).length === params.size &&
      Object.entries(entry.args).every(([key, value]) => params.get(key) === value),
  );
  return matches.length === 1 ? matches[0].id : undefined;
}

export type ClickPoint = { x: number; y: number };
export type GestureHandler = (node: MonitorComponent, kind: GestureKind, point: ClickPoint) => void;

// Один таймер на холст. Пара нажатий должна относиться к одному экземпляру
// и одному устройству ввода, даже если на схеме несколько копий шаблона.
export function scenePresses(gesture: GestureHandler) {
  let pending:
    | { node: MonitorComponent; touch: boolean; timer: ReturnType<typeof setTimeout> }
    | undefined;
  function cancel() {
    clearTimeout(pending?.timer);
    pending = undefined;
  }
  function press(node: MonitorComponent, touch: boolean, point: ClickPoint) {
    const twice = pending?.node === node && pending.touch === touch;
    cancel();
    const single = node.gestures.some((g) => g.on === 'click');
    if (!node.gestures.some((g) => g.on === 'doubleClick')) {
      if (single) gesture(node, 'click', point);
      return;
    }
    if (twice) {
      gesture(node, 'doubleClick', point);
      return;
    }
    pending = {
      node,
      touch,
      timer: setTimeout(() => {
        pending = undefined;
        if (single) gesture(node, 'click', point);
      }, 400),
    };
  }
  return { press, cancel };
}
