'use client';

import React from 'react';
import { Group, Rect, Path } from 'react-konva';
import { LeafElement, parseDashArray } from '@/core/scene';
import type { ShapeElementProps, ThemeColors } from '../types';
import { ShapeInscription } from './ShapeInscription';

interface RectShapeElementProps extends ShapeElementProps {
  /** Вид элемента, уже посчитанный `ShapeElement` (состояние + рантайм). */
  rendered: LeafElement;
  themeColors: ThemeColors;
}

/** Прямоугольник — фигура по умолчанию для типов без своего компонента. */
export function RectShapeElement({
  el,
  rendered,
  isSelected,
  onElementClick,
  updateElementVisual,
  themeColors,
}: RectShapeElementProps) {
  const w = rendered.w,
    h = rendered.h;
  const x = Math.min(w / 2, rendered.rx ?? 0),
    y = Math.min(h / 2, rendered.ry ?? x);
  const paint = {
    fill: rendered.color || rendered.bg || 'rgba(200,200,200,0.5)',
    stroke: isSelected ? themeColors.selection : rendered.strokeColor || themeColors.strokeDefault,
    strokeWidth: isSelected ? 2 : rendered.strokeWidth || 1,
    dash: parseDashArray(rendered.strokeDasharray),
  };
  const arc = `A${x} ${y} 0 0 1 `;
  return (
    <Group
      key={el.key}
      id={el.key}
      x={rendered.x}
      y={rendered.y}
      rotation={rendered.rotate || 0}
      draggable
      onDragEnd={(e) => {
        updateElementVisual(el.key, {
          x: e.target.x(),
          y: e.target.y(),
        });
      }}
      onClick={(e) => {
        e.cancelBubble = true;
        onElementClick(el.key, e.evt.shiftKey || e.evt.ctrlKey);
      }}
    >
      {rendered.explicitShapeText && rendered.ry !== undefined && x > 0 && y > 0 ? (
        <Path
          {...paint}
          data={`M${x} 0H${w - x}${arc}${w} ${y}V${h - y}${arc}${w - x} ${h}H${x}${arc}0 ${h - y}V${y}${arc}${x} 0Z`}
        />
      ) : (
        <Rect
          width={w}
          height={h}
          {...paint}
          cornerRadius={rendered.explicitShapeText && rendered.ry === 0 ? 0 : rendered.rx || 0}
        />
      )}
      {/* Надпись читаем из `text`, а `label` оставляем запасным: в старых схемах
          подпись прямоугольника лежит именно в нём (а `label` — ещё и имя в «Слоях»). */}
      <ShapeInscription
        text={
          rendered.explicitShapeText ? (rendered.text ?? '') : rendered.text || rendered.label || ''
        }
        w={rendered.w}
        h={rendered.h}
        inset={4}
        fontSize={rendered.fontSize ?? 14}
        fontFamily={rendered.fontFamily}
        bold={rendered.bold}
        color={rendered.textColor || themeColors.labelDefault}
      />

      {/* Ресайз/поворот одиночного выделения делает SelectionTransformer (Canvas). */}
    </Group>
  );
}
