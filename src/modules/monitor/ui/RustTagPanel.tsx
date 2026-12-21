import { useMemo, useState } from 'react';
import type { MonitorComponent } from '@/shared/contracts/rust/MonitorComponent';
import type { TagFrame } from '@/shared/contracts/rust/TagFrame';
import { SearchInput } from '@/shared/ui/field/SearchInput';
import { Badge } from '@/shared/ui/Badge';
import { Banner } from '@/shared/ui/Banner';

export function describeTags(root: MonitorComponent) {
  const paths = new Set<string>();
  let scripts = false;
  function visit(component: MonitorComponent) {
    for (const prop of [...component.properties, ...component.internalTags, ...component.reads])
      paths.add(prop.path);
    for (const binding of component.bindings)
      if (binding.enabled) {
        scripts = true;
        for (const path of binding.triggers) paths.add(path);
      }
    component.children.forEach(visit);
  }
  visit(root);
  return { paths: Array.from(paths).sort(), scripts };
}
export function RustTagPanel({
  archive = false,
  warning,
  paths,
  scripts,
  values,
}: {
  warning?: string;
  archive?: boolean;
  paths: string[];
  scripts: boolean;
  values: ReadonlyMap<string, TagFrame>;
}) {
  const [filter, setFilter] = useState('');
  const visible = useMemo(
    () => paths.filter((path) => path.toLowerCase().includes(filter.trim().toLowerCase())),
    [paths, filter],
  );
  return (
    <aside
      aria-label="Теги схемы"
      className="flex min-h-0 w-80 flex-col gap-2 border-l bg-card p-3 max-md:h-2/5 max-md:w-full"
    >
      <div className="flex items-center justify-between">
        <strong>Теги схемы</strong>
        {archive ? <Badge tone="warning">Архив</Badge> : <Badge tone="success">На связи</Badge>}
      </div>
      {(warning || (archive && scripts)) && (
        <Banner tone="warning">
          {warning ?? 'В архиве привязки не выполняются.'} Сверяйте значения по списку тегов.
        </Banner>
      )}
      <SearchInput
        aria-label="Поиск тегов"
        placeholder="Путь тега"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      <ul className="min-h-0 divide-y overflow-auto text-sm">
        {visible.map((path) => {
          const tag = values.get(path);
          const good = tag?.quality === 'good' && tag.value !== null;
          return (
            <li key={path} className="space-y-1 py-2">
              <div className="break-all">{path}</div>
              <div className="flex flex-wrap items-center gap-2">
                {good ? (
                  <strong className="break-all tabular-nums">{String(tag.value)}</strong>
                ) : (
                  <Badge tone="warning">
                    {tag?.quality === 'bad' ? 'Плохое качество' : 'Нет данных'}
                  </Badge>
                )}
                {tag?.internal && <Badge>Внутренний</Badge>}
                {tag?.ts != null && (
                  <time
                    className="ml-auto text-xs text-muted-foreground"
                    title={new Date(tag.ts).toLocaleString('ru-RU')}
                  >
                    {archive
                      ? new Date(tag.ts).toLocaleString('ru-RU')
                      : new Date(tag.ts).toLocaleTimeString('ru-RU')}
                  </time>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {!visible.length && (
        <span className="text-sm text-muted-foreground">
          {paths.length ? 'Ничего не найдено' : 'В схеме нет тегов'}
        </span>
      )}
    </aside>
  );
}
