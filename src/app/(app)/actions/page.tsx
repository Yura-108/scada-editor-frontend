import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import ActionsLoader from './ActionsLoader';

export default function Page() {
  return <ActionsLoader rust={rustGatewayEnabled()} />;
}
