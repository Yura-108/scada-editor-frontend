import './globals.css';
import { Geist } from 'next/font/google';
import Providers from './providers';
import { ThemeProvider } from 'next-themes';
import React from 'react';
import { ModalRoot } from '@/shared/ui/dialog/ModalRoot';
import { ConfirmRoot } from '@/shared/ui/dialog/ConfirmRoot';
import { cn } from '@/shared/lib/cn';
import type { Metadata } from 'next';
import { headers } from 'next/headers';

// Имя переменной должно совпадать с --font-geist-sans из globals.css (@theme inline).
const geist = Geist({ subsets: ['latin'], variable: '--font-geist-sans' });

/** Название раздела к нему дописывает DocumentTitle рабочей области. */
export const metadata: Metadata = { title: 'SCADA' };

/**
 * Корневой layout: только оболочка документа, провайдеры и глобальные стеки окон.
 *
 * Шапка с навигацией переехала в layout группы (app) — здесь она рендерилась
 * безусловно и висела в том числе над /login.
 */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="ru" suppressHydrationWarning className={cn('font-sans', geist.variable)}>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem nonce={nonce}>
          <Providers>
            {children}
            <ModalRoot />
            {/* Отдельный стек — подтверждение может открыться поверх обычной модалки. */}
            <ConfirmRoot />
          </Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
