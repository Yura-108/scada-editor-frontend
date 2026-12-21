import type { NextRequest } from 'next/server';
import { proxyRustTemplate } from '@/server/proxy/rustTemplateProxy';
export function POST(request: NextRequest, context: { params: Promise<Record<string, string>> }) {
  return proxyRustTemplate(request, context, 'restore');
}
