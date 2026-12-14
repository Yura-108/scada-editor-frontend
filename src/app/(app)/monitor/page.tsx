import { headers } from 'next/headers';
import { MONITOR_ORIGIN_HEADER } from '@/server/security/contentSecurityPolicy';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import MonitorEntry from './MonitorEntry';

export default async function Page() {
  if (!rustGatewayEnabled()) return <MonitorEntry />;
  const wsOrigin = (await headers()).get(MONITOR_ORIGIN_HEADER);
  return <MonitorEntry wsOrigin={wsOrigin} />;
}
