'use client';
import { Banner } from '@/shared/ui/Banner';
import { PageFrame } from '@/shared/ui/page/PageFrame';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
const RustReplay = dynamic(() => import('@/modules/monitor').then((m) => m.RustReplay), {
  ssr: false,
});
const JavaMonitor = dynamic(() => import('./MonitorClient'), { ssr: false });
const RustMonitor = dynamic(() => import('@/modules/monitor').then((m) => m.RustMonitor), {
  ssr: false,
});
export default function MonitorEntry({ wsOrigin }: { wsOrigin?: string | null }) {
  const search = useSearchParams();
  if (wsOrigin === undefined) return <JavaMonitor />;
  if (search.get('mode') === 'archive') return <RustReplay />;
  if (!wsOrigin)
    return (
      <PageFrame>
        <Banner tone="destructive">
          Не задан корректный адрес WebSocket монитора. Проверьте RUST_RUNTIME_WS_URL. Для HTTPS
          нужен wss://.{' '}
          <Link className="underline" href="/monitor?mode=archive">
            Перемотка схемы
          </Link>
        </Banner>
      </PageFrame>
    );
  return <RustMonitor wsOrigin={wsOrigin} />;
}
