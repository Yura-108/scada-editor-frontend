import { NextResponse } from 'next/server';
import { protectedRoute } from '@/server/auth/protected';
import { rustChannelResync } from '@/server/proxy/rustChannelTransfer';

export const POST = protectedRoute(
  async () =>
    NextResponse.json(
      { message: 'Перепубликация настроек тегов недоступна для Java' },
      { status: 501 },
    ),
  async (request) => rustChannelResync(request),
);
