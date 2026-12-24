import { useState } from 'react';
import { ChevronDown, ChevronRight, Pencil } from 'lucide-react';
import type { ComponentTemplateSummary } from '@/shared/contracts/rust/ComponentTemplateSummary';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { Input } from '@/shared/ui/field/Input';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { templateGroups } from '../../lib/rustTemplateGroups';

type Props = {
  items: ComponentTemplateSummary[];
  selected?: number;
  select: (item: ComponentTemplateSummary) => void;
  manage?: { checked: number[]; toggle: (id: number) => void; rename: (name: string) => void };
};
export function RustTemplateList({ items, selected, select, manage }: Props) {
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const groups = templateGroups(items, search);
  const filtering = !!search.trim();
  return (
    <>
      <Input
        type="search"
        size="sm"
        aria-label="Поиск шаблонов"
        placeholder="Поиск по названию"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div
        className={manage === undefined ? 'max-h-48 overflow-y-auto' : 'max-h-96 overflow-y-auto'}
      >
        {!groups.length && (
          <p className="py-2 text-sm text-muted-foreground" role="status">
            {items.length ? 'Шаблоны не найдены' : 'Шаблонов пока нет'}
          </p>
        )}
        {groups.map(([group, members]) => {
          const expanded = filtering || !collapsed.includes(group);
          const Icon = expanded ? ChevronDown : ChevronRight;
          return (
            <div key={group} className="mb-1">
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  aria-expanded={expanded}
                  disabled={filtering}
                  className="min-w-0 flex-1 justify-start px-1"
                  onClick={() =>
                    setCollapsed(
                      expanded ? [...collapsed, group] : collapsed.filter((g) => g !== group),
                    )
                  }
                >
                  <Icon size={14} aria-hidden className="shrink-0" />
                  <span className="truncate" title={group || 'Без группы'}>
                    {group || 'Без группы'}
                  </span>
                  <span className="ml-auto text-xs text-muted-foreground">{members.length}</span>
                </Button>
                {group && manage && (
                  <IconButton
                    icon={Pencil}
                    size="xs"
                    label={'Переименовать группу «' + group + '»'}
                    onClick={() => manage.rename(group)}
                  />
                )}
              </div>
              {expanded && (
                <ul className="space-y-0.5 pl-1">
                  {members.map((item) => (
                    <li key={item.id} className="flex items-center gap-1">
                      {manage && (
                        <Checkbox
                          aria-label={'Выбрать «' + item.name + '» для переноса'}
                          checked={manage.checked.includes(item.id)}
                          onChange={() => manage.toggle(item.id)}
                        />
                      )}
                      <Button
                        size="sm"
                        variant={selected === item.id ? 'secondary' : 'ghost'}
                        className="min-w-0 flex-1 justify-between px-2"
                        aria-pressed={selected === item.id}
                        onClick={() => select(item)}
                      >
                        <span title={item.name} className="truncate">
                          {item.name}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          № {item.versionNo}
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
