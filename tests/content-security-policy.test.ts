import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPagePolicy } from '@/server/security/contentSecurityPolicy';

afterEach(() => vi.unstubAllEnvs());

describe('CSP страниц', () => {
  it('учитывает HTTPS на прокси и не передаёт внутренний адрес Rust браузеру', () => {
    vi.stubEnv('RUST_GATEWAY_URL', 'http://internal:9999');
    vi.stubEnv('RUST_RUNTIME_WS_URL', '');
    vi.stubEnv('NEXT_PUBLIC_GATEWAY_URL', '');
    vi.stubEnv('NEXT_PUBLIC_RUNTIME_WS_URL', '');
    const { policy, wsOrigin } = createPagePolicy(
      new NextRequest('http://localhost:3000/monitor', {
        headers: { host: 'scada.test', 'x-forwarded-proto': 'https' },
      }),
    );
    expect(wsOrigin).toBe('wss://scada.test:8080');
    expect(policy).toContain(wsOrigin);
    expect(policy).not.toContain('internal');
  });
  it.each(['ws://insecure.test', 'wss://user@other.test', 'invalid', 'wss://other.test?x=1'])(
    'отклоняет неверную настройку %s для HTTPS',
    (value) => {
      vi.stubEnv('RUST_GATEWAY_URL', 'http://internal:9999');
      vi.stubEnv('RUST_RUNTIME_WS_URL', value);
      expect(createPagePolicy(new NextRequest('https://scada.test/monitor')).wsOrigin).toBeNull();
    },
  );

  it('использует публичный Host вместо адреса standalone-процесса', () => {
    vi.stubEnv('NEXT_PUBLIC_GATEWAY_URL', '');
    vi.stubEnv('NEXT_PUBLIC_RUNTIME_WS_URL', '');
    const request = new NextRequest('https://localhost:3000/login', {
      headers: { host: 'scada.test:443' },
    });
    const { policy } = createPagePolicy(request);
    expect(policy).toContain("connect-src 'self' https://scada.test:8080 wss://scada.test:8080;");
  });

  it('оставляет только origins при переопределении адресов gateway', () => {
    vi.stubEnv('NEXT_PUBLIC_GATEWAY_URL', 'https://gateway.scada.test/editor');
    vi.stubEnv('NEXT_PUBLIC_RUNTIME_WS_URL', 'wss://runtime.scada.test:8443/path');
    vi.stubEnv('CSP_REPORT_URL', 'https://reports.scada.test/csp');
    const { policy, reportUrl } = createPagePolicy(new NextRequest('https://scada.test/login'));
    expect(policy).toContain(
      "connect-src 'self' https://gateway.scada.test wss://gateway.scada.test wss://runtime.scada.test:8443;",
    );
    expect(policy).toContain('report-uri https://reports.scada.test/csp; report-to csp');
    expect(reportUrl).toBe('https://reports.scada.test/csp');
  });

  it.each(['', 'http://reports.scada.test/csp', 'https://reports.scada.test/csp;'])(
    'применяет CSP без адреса отчётов %j',
    (url) => {
      vi.stubEnv('CSP_REPORT_URL', url);
      const { policy, reportUrl } = createPagePolicy(new NextRequest('https://scada.test/login'));
      expect(reportUrl).toBeUndefined();
      expect(policy).not.toContain('report-uri');
      expect(policy).toContain("frame-ancestors 'none'");
    },
  );
});
