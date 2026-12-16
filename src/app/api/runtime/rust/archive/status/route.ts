import type { NextRequest } from 'next/server';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { proxyRustRead } from '@/server/proxy/rustReadProxy';
export async function GET(request: NextRequest) {
  if (!rustGatewayEnabled()) return new Response(null, { status: 404 });
  return proxyRustRead(request, '/runtime/archive/status');
}
