'use client';
import { monitorTransform } from '../model/rustMonitorView';
import { componentAt } from '../model/rustComponentMenu';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { scenePresses, type GestureHandler } from '../model/rustGestures';
import { Layer, Group, Stage, Rect } from 'react-konva';
import { type EditorRenderContext, ShapeElement, useThemeColors } from '@/core/canvas';
import { type DiagramElement, renderMonitorDrawing, sortByZIndex } from '@/core/scene';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';
import type { MonitorScene } from '@/shared/contracts/rust/MonitorScene';
import type { TagFrame } from '@/shared/contracts/rust/TagFrame';

type Values = ReadonlyMap<string, TagFrame>;
const noop = () => {};
type Frames = ReadonlyMap<string, string>;
type DrawingProps = {
  frames?: Frames;
  node: MonitorComponent;
  values: Values;
  ctx: EditorRenderContext;
};
function Drawing({ node, values, frames, ctx }: DrawingProps) {
  const { x, y, rotation } = node.place;
  const frame = frames?.get(node.id);
  const elements = renderMonitorDrawing(
    frame === undefined ? node : { ...node, initialFrame: frame },
    values,
  );
  const byKey = new Map(elements.map((el) => [el.key, el]));
  function shape(el: DiagramElement): React.ReactNode {
    if (el.visible === false) return null;
    if (el.type !== 'group')
      return (
        <ShapeElement
          key={el.key}
          el={el}
          ctx={ctx}
          isSelected={false}
          isEditing={false}
          focusedCell={null}
          stateId={undefined}
          runtime={undefined}
        />
      );
    return (
      <Group
        key={el.key}
        x={el.x}
        y={el.y}
        rotation={
          el.rustRotation ??
          ('rotate' in el && typeof el.rotate === 'number' ? el.rotate : undefined)
        }
        opacity={'opacity' in el && typeof el.opacity === 'number' ? el.opacity : undefined}
      >
        {sortByZIndex(el.children.map((key) => byKey.get(key)!)).map(shape)}
      </Group>
    );
  }
  const children = [
    ...elements
      .filter((el) => el.parentKey === node.id)
      .map((el) => ({ z: el.zIndex ?? 0, element: shape(el) })),
    ...node.children.map((child) => ({
      z: child.zIndex ?? 0,
      element: (
        <MemoDrawing frames={frames} key={child.id} node={child} values={values} ctx={ctx} />
      ),
    })),
  ];
  return (
    <Group key={node.id} x={x} y={y} rotation={rotation}>
      {children.sort((a, b) => a.z - b.z).map((child) => child.element)}
    </Group>
  );
}

// Большинство компонентов листовые. Не пересобираем их рисунок из-за чужого тега.
const MemoDrawing = memo(Drawing, (before, after) => {
  const { node } = after;
  if (before.frames?.get(node.id) !== after.frames?.get(node.id)) return false;
  if (node !== before.node || before.ctx !== after.ctx || node.children.length) return false;
  return [...node.properties, ...node.internalTags].every(
    ({ path }) => before.values.get(path) === after.values.get(path),
  );
});

function Targets({
  node,
  press,
}: {
  node: MonitorComponent;
  press: ReturnType<typeof scenePresses>['press'];
}) {
  const { x, y, w, h, rotation } = node.place;
  return (
    <Group x={x} y={y} rotation={rotation}>
      {node.gestures?.length > 0 && (
        <Rect
          width={w}
          height={h}
          fill="transparent"
          onClick={(e) => {
            if (e.evt.button === 0) press(node, false, { x: e.evt.clientX, y: e.evt.clientY });
          }}
          onTap={(e) => {
            const touch = e.evt.changedTouches[0];
            if (touch) press(node, true, { x: touch.clientX, y: touch.clientY });
          }}
        />
      )}
      {[...node.children]
        .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
        .map((child) => (
          <Targets key={child.id} node={child} press={press} />
        ))}
    </Group>
  );
}
const ActionTargets = memo(Targets);
export function RustMonitorCanvas(props: Parameters<typeof SceneCanvas>[0]) {
  const { id, canvas } = props.scene;
  return <SceneCanvas key={JSON.stringify([id, canvas.monitorView])} {...props} />;
}
function SceneCanvas({
  scene,
  values,
  gesture,
  contextMenu,
  frames,
}: {
  frames?: Frames;
  scene: MonitorScene;
  values: Values;
  contextMenu?: (node: MonitorComponent, point: { x: number; y: number }) => void;
  gesture?: GestureHandler;
}) {
  const presses = useMemo(() => gesture && scenePresses(gesture), [gesture]);
  useEffect(() => presses?.cancel, [presses, scene]);
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const { themeColors } = useThemeColors();
  const ctx = useMemo<EditorRenderContext>(
    () => ({
      themeColors,
      snap: (v) => v,
      updateElementVisual: noop,
      onElementClick: noop,
      enterGroup: noop,
      resolveClickTarget: () => null,
      closeMenu: noop,
      onStartTextEdit: noop,
      onTableCellClick: noop,
    }),
    [themeColors],
  );
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const { w, h, background } = scene.canvas;
  const [top, setTop] = useState<number>();
  const { scale, x: left, y: offset, top: visibleTop } = monitorTransform(scene.canvas, size, top);
  const transform = {
    scaleX: scale,
    scaleY: scale,
    x: left,
    y: offset,
    clipWidth: w,
    clipHeight: h,
  };
  useEffect(() => {
    const box = ref.current;
    if (!box || visibleTop === undefined) return;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      if (event.ctrlKey || !event.deltaY) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1;
      setTop((previous) => {
        const current = monitorTransform(scene.canvas, size, previous).top;
        if (current === undefined) return previous;
        return monitorTransform(scene.canvas, size, current + (event.deltaY * unit) / scale).top;
      });
    }
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  }, [scene.canvas, size, scale, visibleTop]);
  return (
    <div
      ref={ref}
      onContextMenu={(event) => {
        if (!contextMenu || !scale) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const point = { x: event.clientX, y: event.clientY };
        const x = (point.x - bounds.left - left) / scale;
        const y = (point.y - bounds.top - offset) / scale;
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const node = componentAt(scene.root, { x, y });
        if (!node) return;
        event.preventDefault();
        presses?.cancel();
        contextMenu(node, point);
      }}
      className="min-h-0 min-w-0 flex-1 overflow-hidden bg-muted"
      role="img"
      aria-label={scene.name}
    >
      <Stage {...size} listening={!!gesture}>
        <Layer listening={false}>
          <Group {...transform}>
            <Rect width={w} height={h} fill={background || themeColors.canvasBg} />
            <MemoDrawing frames={frames} node={scene.root} values={values} ctx={ctx} />
          </Group>
        </Layer>
        {presses && (
          <Layer>
            <Group {...transform}>
              <ActionTargets node={scene.root} press={presses.press} />
            </Group>
          </Layer>
        )}
      </Stage>
    </div>
  );
}
