import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import EditorEntry from './EditorEntry';

export default function Page() {
  return <EditorEntry rust={rustGatewayEnabled()} />;
}
