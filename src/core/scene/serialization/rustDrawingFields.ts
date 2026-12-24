import type { Component } from '@/shared/contracts/rust/Component';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';
import type { DiagramElement } from '../types/editorElement.type';
import type { CellSource } from '@/shared/contracts/rust/CellSource';
import type { Value } from '@/shared/contracts/rust/Value';
type Fields =
  | Pick<Component, 'properties' | 'internalTags'>
  | Pick<MonitorComponent, 'properties' | 'internalTags'>;
export function rustDrawingFields(c: Fields, values: ReadonlyMap<string, Value | undefined>) {
  const tags = new Map([...c.properties, ...c.internalTags].map((t) => [t.name, t]));
  function cell({ property, field }: CellSource) {
    const tag = tags.get(property);
    if (field === 'value') return values.get(property);
    if (!tag) return;
    if (field === 'name' || field === 'valueType') return tag[field];
    if (field === 'label' && 'label' in tag) return tag.label;
    if (field === 'default' && 'default' in tag) return tag.default;
    if (field === 'gatewayName' && 'gatewayName' in tag) return tag.gatewayName;
    if (field === 'tag') {
      if ('path' in tag) return tag.path;
      if ('tag' in tag) return 'absolute' in tag.tag ? tag.tag.absolute : tag.tag.relative;
    }
  }
  function pens(el: DiagramElement, names: string[]) {
    el.properties = names.flatMap((name) => {
      const tag = tags.get(name);
      if (!tag) return [];
      return [
        {
          name,
          label: 'label' in tag ? tag.label : name,
          tag_id: 'path' in tag ? tag.path : 'preview:' + tag.key,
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
  }
  return { cell, pens };
}
