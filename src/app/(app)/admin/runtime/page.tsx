import { notFound, redirect } from 'next/navigation';
import { getUser } from '@/server/auth/getUser';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { RuntimeAdmin } from '@/modules/admin';

export default async function Page() {
  if (!rustGatewayEnabled()) notFound();
  if (!(await getUser())?.admin) redirect('/');
  return <RuntimeAdmin />;
}
