'use client';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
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
        rotation={'rotate' in el && typeof el.rotate === 'number' ? el.rotate : undefined}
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

type GestureHandler = (node: MonitorComponent, kind: 'click' | 'doubleClick') => void;
function Targets({ node, gesture }: { node: MonitorComponent; gesture: GestureHandler }) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), [node, gesture]);
  const kinds = (node.gestures ?? [])
    .filter((g) => g.run.kind === 'action' || g.run.kind === 'menu')
    .map((g) => g.on);
  function click() {
    if (!kinds.includes('click')) return;
    clearTimeout(timer.current);
    if (kinds.includes('doubleClick'))
      timer.current = setTimeout(() => gesture(node, 'click'), 400);
    else gesture(node, 'click');
  }
  function twice() {
    clearTimeout(timer.current);
    if (kinds.includes('doubleClick')) gesture(node, 'doubleClick');
  }
  const { x, y, w, h, rotation } = node.place;
  return (
    <Group x={x} y={y} rotation={rotation}>
      {kinds.length > 0 && (
        <Rect
          width={w}
          height={h}
          fill="transparent"
          onClick={(e) => {
            if (e.evt.button === 0) click();
          }}
          onTap={click}
          onDblClick={(e) => {
            if (e.evt.button === 0) twice();
          }}
          onDblTap={twice}
        />
      )}
      {[...node.children]
        .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
        .map((child) => (
          <Targets key={child.id} node={child} gesture={gesture} />
        ))}
    </Group>
  );
}
const ActionTargets = memo(Targets);
export function RustMonitorCanvas({
  scene,
  values,
  gesture,
  frames,
}: {
  frames?: Frames;
  scene: MonitorScene;
  values: Values;
  gesture?: GestureHandler;
}) {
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
  const scale = Math.min(size.width / w, size.height / h);
  return (
    <div
      ref={ref}
      className="min-h-0 min-w-0 flex-1 overflow-hidden bg-muted"
      role="img"
      aria-label={scene.name}
    >
      <Stage {...size} listening={!!gesture}>
        <Layer listening={false}>
          <Group
            scaleX={scale}
            scaleY={scale}
            x={(size.width - w * scale) / 2}
            y={(size.height - h * scale) / 2}
            clipWidth={w}
            clipHeight={h}
          >
            <Rect width={w} height={h} fill={background || themeColors.canvasBg} />
            <MemoDrawing frames={frames} node={scene.root} values={values} ctx={ctx} />
          </Group>
        </Layer>
        {gesture && (
          <Layer>
            <Group
              scaleX={scale}
              scaleY={scale}
              x={(size.width - w * scale) / 2}
              y={(size.height - h * scale) / 2}
              clipWidth={w}
              clipHeight={h}
            >
              <ActionTargets node={scene.root} gesture={gesture} />
            </Group>
          </Layer>
        )}
      </Stage>
    </div>
  );
}
