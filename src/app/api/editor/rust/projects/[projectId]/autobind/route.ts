import type { NextRequest } from 'next/server';
import { proxyRustProjectTemplateAction } from '@/server/proxy/rustTemplateProxy';
export function POST(request: NextRequest, context: { params: Promise<Record<string, string>> }) {
  return proxyRustProjectTemplateAction(request, context, 'autobind');
}
