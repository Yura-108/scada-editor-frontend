import { randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { gatewayOriginsForPage } from '@/shared/lib/gatewayOrigin';

export const CSP_HEADER = 'Content-Security-Policy';

function pageHostname(request: NextRequest): string {
  // У standalone-сервера request.url может содержать адрес прослушивания, например 0.0.0.0.
  // В Host приходит браузерный адрес. Прокси перед Next.js должен сохранять этот заголовок.
  const host = request.headers.get('host') ?? '';
  if (!/^(?:[\w.-]+|\[[a-f\d:.]+\])(?::\d+)?$/i.test(host)) {
    return request.nextUrl.hostname;
  }

  return URL.parse(`http://${host}`)?.hostname ?? request.nextUrl.hostname;
}

function reportEndpoint(): string | undefined {
  const value = process.env.CSP_REPORT_URL;
  const url = value && URL.parse(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.hash) return;
  if (/[\s;,"]/.test(url.href)) return;
  return url.href;
}

export function createPagePolicy(request: NextRequest) {
  const nonce = randomBytes(16).toString('base64');
  const devEval = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
  const gateway = gatewayOriginsForPage({
    hostname: pageHostname(request),
    protocol: request.nextUrl.protocol,
  });

  // CSP разрешает только origin, даже если в настройках подключения есть префикс пути.
  const connections = new Set(
    [gateway.http, gateway.http.replace(/^http/, 'ws'), gateway.ws.replace(/^http/, 'ws')]
      .map((value) => URL.parse(value))
      .filter((url): url is URL => Boolean(url && /^(?:https?|wss?):$/.test(url.protocol)))
      .map((url) => url.origin),
  );
  const reportUrl = reportEndpoint();

  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${devEval}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    ["connect-src 'self'", ...connections].join(' '),
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(reportUrl ? [`report-uri ${reportUrl}`, 'report-to csp'] : []),
  ].join('; ');

  return { nonce, policy, reportUrl };
}
