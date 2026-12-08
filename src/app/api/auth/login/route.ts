import { parseSessionPair, setTokenCookie } from '@/server/auth/setTokenCookies';
import { callAuth } from '@/server/auth/auth';
import { rustLogin } from '@/server/auth/rustAuthRoutes';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';

export async function POST(request: Request) {
  if (rustGatewayEnabled()) return rustLogin(request);
  const body = await request.json().catch(() => undefined);
  if (body === undefined) {
    return Response.json({ message: 'Некорректный запрос' }, { status: 400 });
  }
  const { ok, status, data, retryAfter } = await callAuth('/api/auth/login', body);

  // 10 неудачных попыток за 15 минут — учётка закрыта до конца окна, даже с верным паролем.
  if (status === 429) {
    const minutes = Math.max(1, Math.ceil((retryAfter ?? 60) / 60));
    return Response.json(
      { message: `Слишком много неудачных попыток, повторите через ${minutes} мин.` },
      { status, headers: retryAfter != null ? { 'Retry-After': String(retryAfter) } : undefined },
    );
  }

  if (!ok) {
    // На 401 бэкенд присылает английское «Invalid credentials» — оператору нужен свой текст.
    // Остальные отказы (учётка отключена, сервис недоступен) — как сказал бэкенд.
    const message =
      status === 401 ? 'Неверный логин или пароль' : (data.message ?? 'Не удалось войти');
    return Response.json({ message }, { status });
  }

  const pair = parseSessionPair(data);
  if (!pair) {
    return Response.json({ message: 'Бэкенд не вернул токен' }, { status: 502 });
  }

  return setTokenCookie(pair, request);
}
