import { headers } from 'next/headers';
import { MONITOR_ORIGIN_HEADER } from '@/server/security/contentSecurityPolicy';
import { EditorNotifications } from './EditorNotifications';
import React from 'react';
import { Cpu } from 'lucide-react';
import { getUser } from '@/server/auth/getUser';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import {
  DocumentTitle,
  HeaderNav,
  LogoLink,
  SessionUserBootstrap,
  UserMenu,
} from '@/modules/shell';
import EditorStoreBinding from './EditorStoreBinding';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';

/**
 * Оболочка рабочей области: шапка с навигацией + содержимое страницы.
 *
 * Шапка живёт именно здесь, а не в корневом layout: там она рендерилась
 * безусловно, и неавторизованный пользователь на /login видел полное меню,
 * каждая ссылка которого возвращала его обратно на /login. Страница входа
 * лежит в группе (auth) и этот layout не наследует.
 *
 * Высота шапки задана переменной --app-header-h (globals.css): её же используют
 * утилиты min-h-app / h-app и `top-(--app-header-h)` в редакторе и мониторе.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  const origin = user && rustGatewayEnabled() ? (await headers()).get(MONITOR_ORIGIN_HEADER) : null;

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-toast focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:text-foreground"
      >
        К содержимому
      </a>
      {user && (
        <SessionUserBootstrap
          login={user.login}
          admin={user.admin}
          rustBackend={rustGatewayEnabled()}
        />
      )}
      {origin && <EditorNotifications origin={origin} />}
      <EditorStoreBinding />
      <DocumentTitle />
      <header className="sticky top-0 z-header w-full border-b border-border bg-card dark:bg-card/70 backdrop-blur-md">
        {/* Во всю ширину, а не `container`: разделов стало 7, и в фиксированную ширину
            контейнера они не помещались. Навигация занимает место между логотипом и
            кнопками и сама ужимается по ширине (см. HeaderNav). */}
        <div className="w-full px-4 2xl:px-6 h-(--app-header-h) flex items-center justify-between gap-3">
          {/* Логотип — ссылка на главную (обычное ожидание от шапки) и заодно
              единственное место, где написано название продукта: раньше это был
              немой div, а подпись рядом была закомментирована. */}
          <LogoLink
            href="/channels"
            className="flex shrink-0 items-center gap-3 rounded-lg"
            label="SCADA — на главную"
          >
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shadow-lg shadow-primary/20">
              <Cpu className="w-5 h-5 text-primary-foreground" />
            </div>
            <span className="hidden sm:inline md:hidden lg:inline font-bold text-lg tracking-tight text-foreground">
              SCADA
            </span>
          </LogoLink>

          <HeaderNav rust={rustGatewayEnabled()} isAdmin={user?.admin ?? false} />

          {/* Правая часть: Кнопки действий */}
          <div className="flex shrink-0 items-center gap-2 lg:gap-4">
            <ThemeToggle />
            {user && (
              <>
                <div className="h-8 w-px bg-muted" />
                <UserMenu login={user.login} rust={rustGatewayEnabled()} />
              </>
            )}
          </div>
        </div>
      </header>
      {children}
    </>
  );
}
