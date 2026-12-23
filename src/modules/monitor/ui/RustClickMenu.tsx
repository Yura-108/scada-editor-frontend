import { monitorMenuStyles, readMonitorMenu } from '@/core/scene';
import type { MonitorComponent } from '@/shared/contracts/rust';
import { DropdownMenu } from 'radix-ui';
import type { MenuChoice } from '../model/rustClick';
import type { ClickPoint } from '../model/rustGestures';
import type { Choice } from '../model/rustOperator';

export function RustClickMenu({
  point,
  node,
  options,
  items,
  allowed,
  select,
  close,
}: {
  node: MonitorComponent;
  options?: () => void;
  point: ClickPoint;
  items: MenuChoice[];
  allowed: (choice: Choice) => boolean;
  select: (choice: Choice) => void;
  close: () => void;
}) {
  const styles = monitorMenuStyles(readMonitorMenu(node.monitorMenu));
  return (
    <DropdownMenu.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DropdownMenu.Trigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed"
          style={{ left: point.x, top: point.y }}
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          style={styles.panel}
          aria-label="Действия компонента"
          align="start"
          collisionPadding={8}
          className="z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] max-w-[min(90vw,24rem)] overflow-auto rounded-md border bg-card p-1 text-sm text-foreground shadow-lg"
        >
          <DropdownMenu.Label className="px-3 py-1 text-xs break-all text-muted-foreground">
            {node.name} · {node.id}
          </DropdownMenu.Label>
          {options && (
            <DropdownMenu.Item
              style={styles.item}
              onSelect={(event) => {
                event.preventDefault();
                options();
              }}
              className="cursor-pointer rounded px-3 py-2 outline-none data-[highlighted]:bg-muted"
            >
              Опции
            </DropdownMenu.Item>
          )}
          {items.map(({ label, choice }, i) => (
            <DropdownMenu.Item
              style={styles.item}
              key={i}
              disabled={!allowed(choice)}
              onSelect={(event) => {
                event.preventDefault();
                select(choice);
              }}
              className="cursor-pointer rounded px-3 py-2 break-words outline-none data-[disabled]:cursor-default data-[disabled]:opacity-60 data-[highlighted]:bg-muted"
            >
              {label}
              {!allowed(choice) && ' · Требуется уровень ' + choice.action.level}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
