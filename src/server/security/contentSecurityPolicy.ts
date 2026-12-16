import { randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { isHttpsRequest } from '@/server/auth/setTokenCookies';
import { gatewayOriginsForPage } from '@/shared/lib/gatewayOrigin';

export const MONITOR_ORIGIN_HEADER = 'x-scada-monitor-origin';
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

/** Только публичный origin. Адрес BFF может указывать на внутреннее имя Docker. */
function monitorOrigin(fallback: string, secure: boolean) {
  const value =
    process.env.RUST_RUNTIME_WS_URL?.trim() ||
    (
      process.env.NEXT_PUBLIC_RUNTIME_WS_URL ||
      process.env.NEXT_PUBLIC_GATEWAY_URL ||
      fallback
    ).replace(/^http/, 'ws');
  const url = URL.parse(value);
  if (
    !url ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(url.protocol === 'wss:' || (!secure && url.protocol === 'ws:'))
  )
    return null;
  return url.origin;
}

export function createPagePolicy(request: NextRequest) {
  const nonce = randomBytes(16).toString('base64');
  const devEval = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
  const rust = rustGatewayEnabled();
  const secure = isHttpsRequest(request);
  const gateway = gatewayOriginsForPage({
    hostname: pageHostname(request),
    protocol: rust ? (secure ? 'https:' : 'http:') : request.nextUrl.protocol,
  });

  const wsOrigin = rust ? monitorOrigin(gateway.ws, secure) : gateway.ws.replace(/^http/, 'ws');
  // CSP разрешает только origin, даже если в настройках подключения есть префикс пути.
  const connections = new Set(
    [gateway.http, gateway.http.replace(/^http/, 'ws'), wsOrigin ?? '']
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

  return { nonce, policy, reportUrl, wsOrigin };
}
