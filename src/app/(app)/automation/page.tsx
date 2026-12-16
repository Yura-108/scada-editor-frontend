import Link from 'next/link';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { PageHeader } from '@/shared/ui/page/PageHeader';
import { PageFrame } from '@/shared/ui/page/PageFrame';
import { EmptyState } from '@/shared/ui/EmptyState';
import AutomationEntry from './AutomationEntry';

export const dynamic = 'force-dynamic';

export default function Page() {
  if (!rustGatewayEnabled()) return <AutomationEntry />;
  return (
    <PageFrame>
      <PageHeader title="Автоматизация" alwaysShowTitle />
      <EmptyState
        title="Автоматизация недоступна в версии Rust"
        description="Создание и запуск задач автоматизации доступны в версии Java."
        action={
          <Link className="text-primary underline" href="/editor">
            Перейти в редактор схем
          </Link>
        }
      />
    </PageFrame>
  );
}
