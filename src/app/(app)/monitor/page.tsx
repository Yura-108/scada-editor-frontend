import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import MonitorEntry from './MonitorEntry';

export default function Page() {
  return <MonitorEntry rust={rustGatewayEnabled()} />;
}
