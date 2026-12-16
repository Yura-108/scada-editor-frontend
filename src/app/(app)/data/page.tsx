import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import DataClient from './DataClient';
export const dynamic = 'force-dynamic';
export default function Page() {
  return <DataClient rust={rustGatewayEnabled()} />;
}
