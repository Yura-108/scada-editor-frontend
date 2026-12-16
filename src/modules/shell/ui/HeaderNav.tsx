'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { cn } from '@/shared/lib/cn';
import { Menu, X } from 'lucide-react';
import { Tooltip } from 'radix-ui';
import { adminItem, baseNavItems, isSectionActive, type NavItem } from '../lib/navItems';
import { guardedClick } from '@/shared/lib/unsavedGuard';

const linkBase = cn(
  'flex shrink-0 items-center justify-center gap-2 rounded-xl transition-all duration-200 whitespace-nowrap',
  'active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
);
const linkActive = 'text-foreground bg-accent shadow-[inset_0_0_0_1px_var(--border)]';
// Было "hover:text-gray-900 dark:text-white": tailwind-merge оставлял последний dark:text-*,
// поэтому в тёмной теме неактивный пункт всегда был белым и не отличался от активного.
const linkIdle = 'text-muted-foreground hover:text-foreground hover:bg-accent/60';

function ItemContent({
  item,
  isActive,
  labeled,
}: {
  item: NavItem;
  isActive: boolean;
  labeled: boolean;
}) {
  return (
    <>
      <item.icon
        className={cn(
          'w-5 h-5 shrink-0 transition-colors xl:size-4',
          isActive ? 'text-primary' : 'text-current',
        )}
      />
      <span
        className={cn(
          'min-w-0 truncate xl:block xl:max-w-full xl:shrink-0 xl:overflow-visible xl:whitespace-normal xl:text-center xl:leading-tight',
          !labeled && 'hidden',
        )}
      >
        {item.name}
      </span>
    </>
  );
}

export default function HeaderNav({ isAdmin = false, rust }: { isAdmin?: boolean; rust: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const sections = rust ? baseNavItems.filter((item) => item.href !== '/automation') : baseNavItems;
  const navItems = isAdmin ? [...sections, adminItem] : sections;
  const activeItem = navItems.find((item) => isSectionActive(pathname, item.href));
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuAction = mobileOpen ? 'Закрыть меню' : 'Открыть меню';

  return (
    <>
      <Tooltip.Provider delayDuration={150} skipDelayDuration={300}>
        <nav
          className="hidden min-w-0 flex-1 items-center justify-center gap-1 overflow-hidden md:flex"
          aria-label="Разделы"
        >
          {navItems.map((item) => {
            const isActive = activeItem === item;
            const link = (
              <Link
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.name}
                onClick={guardedClick(() => router.push(item.href))}
                className={cn(
                  linkBase,
                  'xl:h-14 xl:max-w-36 xl:min-w-min xl:flex-auto xl:shrink xl:flex-col xl:gap-0.5 xl:px-1 xl:py-1 xl:text-xs xl:font-medium',
                  isActive ? 'min-w-0 shrink px-2 py-2 text-sm font-medium' : 'p-2.5',
                  isActive ? linkActive : linkIdle,
                )}
              >
                <ItemContent item={item} isActive={isActive} labeled={isActive} />
              </Link>
            );
            return (
              <Tooltip.Root key={item.href}>
                <Tooltip.Trigger asChild>{link}</Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Content
                    side="bottom"
                    sideOffset={6}
                    className="z-dropdown rounded-md bg-foreground px-2.5 py-1.5 text-xs font-medium text-background shadow-lg select-none"
                  >
                    {item.name}
                    <Tooltip.Arrow className="fill-foreground" />
                  </Tooltip.Content>
                </Tooltip.Portal>
              </Tooltip.Root>
            );
          })}
        </nav>
      </Tooltip.Provider>

      {/* Мобильная навигация: раньше меню было просто `hidden md:flex`, то есть на
        узком экране разделы приложения оказывались недостижимы вовсе. */}
      <div className="relative min-w-0 md:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav"
          aria-label={activeItem ? `${activeItem.name}. ${menuAction}` : menuAction}
          title={menuAction}
          className="flex w-full items-center gap-2 rounded-md p-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          {mobileOpen ? <X className="size-5 shrink-0" /> : <Menu className="size-5 shrink-0" />}
          {activeItem && <span className="truncate">{activeItem.name}</span>}
        </button>

        {mobileOpen && (
          <nav
            id="mobile-nav"
            aria-label="Разделы"
            className="absolute left-1/2 -translate-x-1/2 top-full mt-2 z-dropdown min-w-52 rounded-xl border border-border bg-card p-1 shadow-2xl"
          >
            {navItems.map((item) => {
              const isActive = activeItem === item;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={(e) => {
                    // Переход по ссылке закрывает меню.
                    setMobileOpen(false);
                    guardedClick(() => router.push(item.href))(e);
                  }}
                  className={cn(
                    'flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                    isActive
                      ? 'text-foreground bg-accent'
                      : 'text-muted-foreground hover:bg-accent/60',
                  )}
                >
                  <item.icon
                    className={cn('w-4 h-4', isActive ? 'text-primary' : 'text-current')}
                  />
                  {item.name}
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </>
  );
}
