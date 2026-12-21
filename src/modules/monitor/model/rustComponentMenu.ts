import type { MonitorComponent, ArgDecl } from '@/shared/contracts/rust';
import type { ClickPoint } from './rustGestures';
import { writable } from './rustOperator';

export function sceneWrites(root: MonitorComponent, level: number) {
  const options = new Map<MonitorComponent, ArgDecl[]>();
  function visit(node: MonitorComponent) {
    const fields = writable(node, undefined, level);
    if (fields.length) options.set(node, fields);
    node.children.forEach(visit);
  }
  visit(root);
  return options;
}

// Обратное преобразование относительно начала родителя, как в Group холста.
// Не пропускаем нажатие сквозь верхний компонент к чужим командам.
export function componentAt(
  node: MonitorComponent,
  point: ClickPoint,
): MonitorComponent | undefined {
  const { x, y, w, h, rotation = 0 } = node.place;
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians),
    sin = Math.sin(radians);
  const local = {
    x: (point.x - x) * cos + (point.y - y) * sin,
    y: (point.y - y) * cos - (point.x - x) * sin,
  };
  const children = [...node.children].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  for (let i = children.length - 1; i >= 0; i--) {
    const hit = componentAt(children[i], local);
    if (hit) return hit;
  }
  if (local.x >= 0 && local.y >= 0 && local.x < w && local.y < h) return node;
}
