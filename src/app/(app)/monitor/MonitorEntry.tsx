'use client';
import dynamic from 'next/dynamic';
const JavaMonitor = dynamic(() => import('./MonitorClient'), { ssr: false });
const RustMonitor = dynamic(() => import('@/modules/monitor').then((m) => m.RustMonitor), {
  ssr: false,
});
export default function MonitorEntry({ rust }: { rust: boolean }) {
  return rust ? <RustMonitor /> : <JavaMonitor />;
}
