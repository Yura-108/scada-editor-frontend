import { useId } from 'react';
import {
  measureText,
  rustMirror,
  circleRadius,
  parseCurvePoints,
  GRID,
  getElementIndex,
  type DiagramElement,
  type LeafElement,
} from '@/core/scene';
import { rustPolygonPoints } from '../../../lib/rustAppearance';
import type { HandleBox } from '../../../lib/rustCanvasLayout';
import type { Box } from '../../../lib/rustGeometry';

function arcPath(el: LeafElement) {
  const r = Math.max(GRID, el.radius ?? (el.w || 2 * GRID) / 2);
  const inner = Math.min(r, Math.max(0, el.innerRadius ?? 0));
  const a = ((el.rotate ?? 0) * Math.PI) / 180;
  const degrees = (((el.angle ?? 90) % 360) + 360) % 360 || 360;
  const b = a + (degrees * Math.PI) / 180;
  const point = (radius: number, t: number) =>
    [r + radius * Math.cos(t), r + radius * Math.sin(t)].join(' ');
  const segment = (radius: number, reverse: boolean) => {
    const cmd = 'A' + radius + ' ' + radius + ' 0 0 ' + (reverse ? 0 : 1) + ' ';
    return cmd + point(radius, (a + b) / 2) + cmd + point(radius, reverse ? a : b);
  };
  let d = 'M' + point(r, a) + segment(r, false);
  if (inner) d += 'L' + point(inner, b) + segment(inner, true) + 'Z';
  else if (el.arcClosed && degrees !== 360) d += 'L' + r + ' ' + r + 'Z';
  return d;
}

function arrow(el: LeafElement, p: number[], reverse = false) {
  const end = reverse ? 0 : p.length - 2;
  const before = reverse ? 2 : p.length - 4;
  const angle = (Math.atan2(p[end + 1] - p[before + 1], p[end] - p[before]) * 180) / Math.PI;
  const length = Math.max(8, (el.strokeWidth || 2) * 2.5),
    half = Math.max(7, (el.strokeWidth || 2) * 2.2) / 2;
  return (
    <path
      vectorEffect="non-scaling-stroke"
      transform={`translate(${p[end]} ${p[end + 1]}) rotate(${angle})`}
      d={`M0 0L${-length} ${half}V${-half}Z`}
    />
  );
}
function outline(el: LeafElement) {
  const vectorEffect = 'non-scaling-stroke';
  const w = el.w || 80,
    h = el.h || 40;
  if (el.type === 'text' && el.text) {
    const size = measureText(el);
    return <rect vectorEffect={vectorEffect} width={size.w} height={size.h} />;
  }
  if (el.type === 'circle') {
    const r = circleRadius(el.radius, el.w);
    return <circle vectorEffect={vectorEffect} cx={r} cy={r} r={r} />;
  }
  if (el.type === 'polygon') {
    const points = rustPolygonPoints(el);
    return <polygon vectorEffect={vectorEffect} points={points.join(' ')} />;
  }
  if (el.type === 'arc')
    return (
      <path
        vectorEffect={vectorEffect}
        d={arcPath(el)}
        fill={el.innerRadius || el.arcClosed ? undefined : 'none'}
      />
    );
  if (el.type === 'line' || el.type === 'curve') {
    const p =
      el.type === 'curve'
        ? parseCurvePoints(el.points)
        : [
            (el.x1 ?? el.x) - el.x,
            (el.y1 ?? el.y) - el.y,
            (el.x2 ?? el.x + 80) - el.x,
            (el.y2 ?? el.y) - el.y,
          ];
    return (
      <>
        <path
          fill="none"
          vectorEffect={vectorEffect}
          d={
            'M' + p.slice(0, 2).join(' ') + (el.type === 'curve' ? 'C' : 'L') + p.slice(2).join(' ')
          }
        />
        {el.arrowStart && arrow(el, p, true)}
        {el.arrowEnd && arrow(el, p)}
      </>
    );
  }
  if (el.type === 'path' && el.d) return <path vectorEffect={vectorEffect} d={el.d} />;
  return (
    <rect
      vectorEffect={vectorEffect}
      width={w}
      height={h}
      ry={el.ry}
      rx={el.rx ?? (el.type === 'gauge' ? 6 : 0)}
      transform={'rotate(' + (el.rotate ?? 0) + ')'}
    />
  );
}

// Единый силуэт для всех видимых частей. Маска убирает линии внутри
// пересекающихся фигур, два штриха дают контраст на светлом и тёмном фоне.
export function RustContour({
  elements,
  item,
  box,
  zoom,
}: {
  elements: DiagramElement[];
  item: HandleBox;
  box: Box;
  zoom: number;
}) {
  const id = useId();
  const { byKey } = getElementIndex(elements);
  const root = byKey[item.key];
  function draw(el: DiagramElement, top = false): React.ReactNode {
    if (!el || el.visible === false) return null;
    const group = el.type === 'group' && 'groupTransform' in el ? el.groupTransform : undefined;
    const children =
      el.type === 'group'
        ? [...el.composition, ...el.children].filter((k) => byKey[k]?.visible !== false)
        : [];
    const mirror = rustMirror(el);
    const transform = top
      ? ''
      : `translate(${el.x} ${el.y}) rotate(${group?.rotation ?? el.rustRotation ?? 0})`;
    return (
      <g
        key={el.key}
        transform={
          mirror
            ? `${transform} translate(${mirror.x} ${mirror.y}) scale(${mirror.sx} ${mirror.sy})`
            : transform
        }
      >
        {children.length ? (
          <g transform={`scale(${group?.scaleX ?? 1} ${group?.scaleY ?? 1})`}>
            {children.map((k) => draw(byKey[k]))}
          </g>
        ) : (
          outline(el as LeafElement)
        )}
      </g>
    );
  }
  const sx = !item.w || (item.node && !root.rustInstance) ? 1 : box.w / item.w;
  const sy = !item.h || (item.node && !root.rustInstance) ? 1 : box.h / item.h;
  return (
    <g data-rust-contour={root.type} strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <g
          id={id}
          transform={`scale(${zoom * sx} ${zoom * sy}) translate(${item.offset?.x ?? 0} ${item.offset?.y ?? 0})`}
        >
          {draw(root, true)}
        </g>
        <mask
          id={id + '-edge'}
          maskUnits="userSpaceOnUse"
          x="-100%"
          y="-100%"
          width="300%"
          height="300%"
        >
          <rect x="-100%" y="-100%" width="300%" height="300%" fill="white" stroke="none" />
          <use href={'#' + id} fill="black" stroke="none" />
        </mask>
      </defs>
      <g mask={'url(#' + id + '-edge)'}>
        <use href={'#' + id} strokeWidth={7} className="stroke-background" />
        <use href={'#' + id} strokeWidth={4} />
      </g>
    </g>
  );
}
