'use client';
import { Banner } from '@/shared/ui/Banner';
import { PageFrame } from '@/shared/ui/page/PageFrame';
import dynamic from 'next/dynamic';
const JavaMonitor = dynamic(() => import('./MonitorClient'), { ssr: false });
const RustMonitor = dynamic(() => import('@/modules/monitor').then((m) => m.RustMonitor), {
  ssr: false,
});
export default function MonitorEntry({ wsOrigin }: { wsOrigin?: string | null }) {
  if (wsOrigin === undefined) return <JavaMonitor />;
  if (!wsOrigin)
    return (
      <PageFrame>
        <Banner tone="destructive">
          Не задан корректный адрес WebSocket монитора. Проверьте RUST_RUNTIME_WS_URL. Для HTTPS
          нужен wss://.
        </Banner>
      </PageFrame>
    );
  return <RustMonitor wsOrigin={wsOrigin} />;
}
