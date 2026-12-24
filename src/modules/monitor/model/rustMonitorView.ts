import { lockedTopRange, readMonitorView } from '@/core/scene';
import type { Canvas } from '@/shared/contracts/rust/Canvas';

export function monitorTransform(
  canvas: Canvas,
  size: { width: number; height: number },
  top?: number,
) {
  const view = readMonitorView(canvas.monitorView);
  const scale = view ? size.width / view.w : 0;
  if (view && Number.isFinite(scale) && scale > 0) {
    const { min, max } = lockedTopRange(view, canvas, size, scale);
    const y = Math.min(max, Math.max(min, top ?? view.y));
    return { scale, x: -view.x * scale, y: -y * scale, top: y };
  }
  const fit = Math.min(size.width / canvas.w, size.height / canvas.h);
  return {
    scale: fit,
    x: (size.width - canvas.w * fit) / 2,
    y: (size.height - canvas.h * fit) / 2,
    top: undefined,
  };
}
