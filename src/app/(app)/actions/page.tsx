import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import ActionsLoader from './ActionsLoader';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string | string[] }>;
}) {
  const rust = rustGatewayEnabled();
  const id = rust ? (await searchParams).projectId : undefined;
  const linkedProject = typeof id === 'string' ? id : undefined;
  return <ActionsLoader key={linkedProject} rust={rust} linkedProject={linkedProject} />;
}
