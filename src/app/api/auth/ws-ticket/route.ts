import type { NextRequest } from 'next/server';
import { rustAuthResponse } from '@/server/auth/rustAuthRoutes';

export const POST = (request: NextRequest) => rustAuthResponse(request, 'ws-ticket');
