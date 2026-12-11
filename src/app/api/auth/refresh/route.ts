import { NextResponse, type NextRequest } from 'next/server';
import { rustAuthResponse } from '@/server/auth/rustAuthRoutes';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { protectedRoute } from '@/server/auth/protected';

/**
 * Освежить cookie перед подключением STOMP редактора: gateway читает `access_token` из cookie
 * сам, и если страница простояла дольше срока токена без запросов в BFF, сокет получил бы 401.
 * Обновление по `refresh_token` делает `protectedRoute`; токенов в ответе нет — только cookie.
 */
const refreshJava = protectedRoute(async () => new NextResponse(null, { status: 204 }));

export function POST(request: NextRequest, context: Parameters<typeof refreshJava>[1]) {
  return rustGatewayEnabled()
    ? rustAuthResponse(request, 'refresh')
    : refreshJava(request, context);
}
