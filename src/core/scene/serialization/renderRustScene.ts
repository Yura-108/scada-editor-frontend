import { prepareTemplates, instanceDefaults, templateKeyOf, type Templates } from './rustTree';
import type { Instance } from '@/shared/contracts/rust/Instance';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';
import type { TagFrame } from '@/shared/contracts/rust/TagFrame';
import type { Component } from '@/shared/contracts/rust/Component';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { Shape } from '@/shared/contracts/rust/Shape';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';
import type { TemplateDocument } from '@/shared/contracts/rust/TemplateDocument';
import type { TemplateRef } from '@/shared/contracts/rust/TemplateRef';
import type { Value } from '@/shared/contracts/rust/Value';
import type { BaseCanvasElement, DiagramElement, GroupElement } from '../types/editorElement.type';
import { readTrendSettings } from '../element/trendSettings';

type Defaults = ReadonlyMap<string, Value | undefined>;
type LoadTemplate = (ref: TemplateRef) => Promise<TemplateDocument>;

function baseElement(key: string, parentKey: string): BaseCanvasElement {
  return {
    id: null,
    key,
    parentId: null,
    parentKey,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    composition: [],
    children: [],
    scripts: [],
    bindings: [],
    properties: [],
    states: [],
  };
}

function resolveText(text: string | undefined, defaults: Defaults) {
  return text?.replace(/\{\{|\{([^{}]+)\}/g, (match, name: string | undefined) => {
    if (name === undefined) return '{';
    return String(defaults.get(name) ?? match);
  });
}

export function shapeElement(
  shape: Shape,
  props: ShapeProps,
  key: string,
  parentKey: string,
  parentProps: ShapeProps | undefined,
  defaults: Defaults,
): DiagramElement {
  const { cells, trend, source, value, text, rotation, ...visual } = props;
  const displayValue = (source ? defaults.get(source) : undefined) ?? value;
  return {
    ...baseElement(key, parentKey),
    ...visual,
    x: (props.x ?? 0) - (parentProps?.x ?? 0),
    y: (props.y ?? 0) - (parentProps?.y ?? 0),
    ...(shape.kind === 'line' && {
      ...(props.x1 !== undefined && { x1: props.x1 - (parentProps?.x ?? 0) }),
      ...(props.y1 !== undefined && { y1: props.y1 - (parentProps?.y ?? 0) }),
      ...(props.x2 !== undefined && { x2: props.x2 - (parentProps?.x ?? 0) }),
      ...(props.y2 !== undefined && { y2: props.y2 - (parentProps?.y ?? 0) }),
    }),
    type: shape.kind === 'progressBar' ? 'progress_bar' : shape.kind,
    label: shape.name,
    explicitShapeText: true,
    // Название фигуры не является её надписью в модели Rust.
    text: resolveText(text, defaults) ?? '',
    rustRotation: rotation,
    rotate: props.rotate,
    ...(shape.kind === 'group' && { groupTransform: { rotation: rotation ?? props.rotate } }),
    ...(typeof displayValue === 'boolean'
      ? { checked: displayValue, pressed: displayValue, value: Number(displayValue) }
      : { value: displayValue }),
    ...(cells && {
      cells: Object.fromEntries(
        cells.map(({ row, col, source, ...cell }) => {
          const field = source?.field === 'value' ? defaults.get(source.property) : undefined;
          return [
            `${row}_${col}`,
            { ...cell, value: field === undefined ? cell.value : String(field) },
          ];
        }),
      ),
    }),
    ...(trend && {
      trend: readTrendSettings({
        ...trend,
        pens: Object.fromEntries((trend.pens ?? []).map((pen) => [pen.property, pen])),
      }),
    }),
  };
}

export function addDrawing(
  component: Pick<Component, 'drawing' | 'key' | 'frames' | 'initialFrame'>,
  container: GroupElement,
  elements: DiagramElement[],
  editable: boolean,
  defaults: Defaults,
) {
  const initialFrame = component.frames.find((frame) => frame.key === component.initialFrame);
  const overrides = new Map(initialFrame?.overrides.map((entry) => [entry.shape, entry.props]));
  const shapes = new Map(component.drawing.map((shape) => [shape.key, shape]));
  const visual = (shape: Shape) => ({ ...shape.props, ...overrides.get(shape.key) });
  const children = new Map<string, string[]>();
  const rootShapes: string[] = [];
  const drawing: DiagramElement[] = [];
  const shapeKey = (key: string) => `${container.key}/drawing/${key}`;
  for (const shape of component.drawing) {
    const parent = shape.parent === undefined ? undefined : shapes.get(shape.parent);
    if (shape.parent !== undefined && parent?.kind !== 'group')
      throw new Error('В рисунке Rust указана неизвестная группа');
    const key = shapeKey(shape.key);
    if (parent) {
      const siblings = children.get(parent.key);
      if (siblings) siblings.push(key);
      else children.set(parent.key, [key]);
    } else {
      rootShapes.push(key);
    }
    const el = shapeElement(
      shape,
      visual(shape),
      key,
      parent ? shapeKey(parent.key) : container.key,
      parent ? visual(parent) : undefined,
      defaults,
    );
    if (editable) {
      el.rustShape = { component: component.key, shape: shape.key };
    }
    drawing.push(el);
  }
  for (const el of drawing) {
    if (el.type !== 'group') continue;
    const key = el.key.slice(container.key.length + '/drawing/'.length);
    el.children = children.get(key) ?? [];
  }
  elements.push(...drawing);
  container.composition = rootShapes;
}

/** В выпуске адреса развёрнуты. Не выдаём значение по умолчанию за показание. */
export function renderMonitorDrawing(
  component: MonitorComponent,
  tags: ReadonlyMap<string, TagFrame>,
) {
  const values = new Map<string, Value>();
  const valid = new Set<string>();
  for (const property of [...component.properties, ...component.internalTags]) {
    const tag = tags.get(property.path);
    if (tag?.quality === 'good' && tag.value !== null) {
      valid.add(property.name);
      values.set(property.name, tag.value);
    } else values.set(property.name, '—');
  }
  const drawing = component.drawing.map((shape) => {
    const { source } = shape.props;
    if (!source || shape.kind === 'group') return shape;
    if (valid.has(source)) return shape;
    return {
      ...shape,
      kind: 'text' as const,
      props: { ...shape.props, text: '—', value: undefined, source: undefined },
    };
  });
  const elements: DiagramElement[] = [];
  const group: GroupElement = { ...baseElement(component.id, ''), type: 'group' };
  addDrawing({ ...component, drawing }, group, elements, false, values);
  const fields = new Map(
    [...component.properties, ...component.internalTags].map((p) => [p.name, p]),
  );
  drawing.forEach((shape, index) => {
    if (shape.kind !== 'trend') return;
    elements[index].properties = (shape.props.trend?.pens ?? []).flatMap(({ property }) => {
      const tag = fields.get(property);
      if (!tag) return [];
      return [
        {
          name: property,
          label: 'label' in tag ? tag.label : property,
          tag_id: tag.path,
          component_id: null,
          property_type: 'Тег',
          value_type: tag.valueType,
          default_value: '',
          logging: false,
          onChange: '',
          OnCanChange: '',
          access_level: 1,
        },
      ];
    });
  });
  return elements;
}

/** Представление документа для статического просмотра. Скрипты и реакции здесь не исполняются. */
export async function renderRustScene(
  document: SceneDocument,
  sceneId: number,
  loadTemplate: LoadTemplate,
): Promise<DiagramElement[]> {
  const templates: Templates = new Map();
  await prepareTemplates(document.root, templates, loadTemplate);
  return renderLoadedRustScene(document, sceneId, templates);
}
export function renderLoadedRustScene(
  document: SceneDocument,
  sceneId: number,
  templates: Templates,
) {
  const sheet = {
    ...baseElement(`rust:${sceneId}/sheet`, String(sceneId)),
    type: 'rectangle' as const,
    visible: false,
    contur_meta: true,
    ...(document.canvas.monitorView ? { monitorView: document.canvas.monitorView } : {}),
    canvas: {
      width: document.canvas.w,
      height: document.canvas.h,
      background: document.canvas.background,
    },
  };
  const elements: DiagramElement[] = [sheet];

  const activeTemplates = new Set<string>();

  function addComponent(
    component: Component,
    parentKey: string,
    key: string,
    editable = true,
    overrides?: Map<string, Map<string, Value>>,
    instance?: Instance,
    fromScene = false,
  ) {
    const placement = instance?.place ?? component.place;
    const label =
      instance?.label ??
      (instance ? templates.get(templateKeyOf(instance.template))!.name : component.name);
    const zIndex = instance?.zIndex ?? component.zIndex;
    const group: GroupElement = {
      ...baseElement(key, parentKey),
      ...placement,
      type: 'group',
      isComponent: true,
      ...(editable && { rustDrawing: component }),
      ...(instance && {
        rustTemplate: {
          ref: instance.template,
          document: templates.get(templateKeyOf(instance.template))!,
        },
      }),
      ...(instance && fromScene && { rustInstance: instance }),
      label,
      zIndex,
      monitorMenu: component.monitorMenu,
      groupTransform: {
        rotation: placement.rotation,
        scaleX: instance && component.place.w > 0 ? placement.w / component.place.w : undefined,
        scaleY: instance && component.place.h > 0 ? placement.h / component.place.h : undefined,
      },
    };
    elements.push(group);
    const defaults: Defaults = new Map(
      [...component.properties, ...component.internalTags].map((p) => [
        p.name,
        overrides?.get(component.key)?.get(p.key) ?? p.default,
      ]),
    );
    addDrawing(component, group, elements, editable, defaults);

    for (const child of component.children) {
      const node = 'component' in child ? child.component : child.instance;
      const childKey = `${key}/components/${node.key}`;
      if ('component' in child) {
        addComponent(child.component, key, childKey, editable, overrides);
      } else {
        const { template } = child.instance;
        const templateKey = `${template.id}:${template.version}`;
        if (activeTemplates.has(templateKey)) throw new Error('Циклическая ссылка на шаблон Rust');
        const doc = templates.get(templateKey);
        if (!doc) throw new Error('Не загружена версия шаблона ' + templateKey);
        activeTemplates.add(templateKey);
        try {
          addComponent(
            doc.root,
            key,
            childKey,
            false,
            instanceDefaults(doc, child.instance),
            child.instance,
            editable,
          );
        } finally {
          activeTemplates.delete(templateKey);
        }
      }
      group.children.push(childKey);
    }
  }

  addComponent(document.root, String(sceneId), `rust:${sceneId}/root/${document.root.key}`);
  return elements;
}
