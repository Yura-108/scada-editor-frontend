import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { redirect } from 'next/navigation';
import { getUser } from '@/server/auth/getUser';
import AdminClient from './AdminClient';

/**
 * Администрирование: пользователи, их права в проектах, ветки каталога.
 * Не-админа уводим сразу (флаг `admin` профиля) — это удобство: все запросы
 * страницы auth всё равно проверяет сам (403 NOT_ADMIN).
 */
export default async function Page() {
  const user = await getUser();
  if (!user?.admin) redirect('/');
  return <AdminClient rust={rustGatewayEnabled()} />;
}
