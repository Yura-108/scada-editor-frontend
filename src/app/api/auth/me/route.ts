import type { NextRequest } from 'next/server';
import { rustAuthResponse } from '@/server/auth/rustAuthRoutes';

export const GET = (request: NextRequest) => rustAuthResponse(request, 'me');
