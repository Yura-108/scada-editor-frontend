import { API_PREFIX, PROBLEM_JSON } from '@/shared/contracts/rust/constants';

export function rustGatewayEnabled(): boolean {
  return Boolean(process.env.RUST_GATEWAY_URL);
}

/** Маршруты задаёт BFF. Адрес шлюза и токены никогда не берутся из запроса браузера. */
export async function fetchRust(path: `/${string}`, init: RequestInit = {}): Promise<Response> {
  const gateway = process.env.RUST_GATEWAY_URL;
  if (!gateway) throw new Error('RUST_GATEWAY_URL не задан');
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) headers.set('Accept', `application/json, ${PROBLEM_JSON}`);
  if (init.body != null && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json');

  return fetch(`${gateway.replace(/\/+$/, '')}${API_PREFIX}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
    redirect: 'error',
    signal: init.signal ?? AbortSignal.timeout(10_000),
  });
}

export function rustUnavailable(): Response {
  return Response.json(
    { message: 'Rust gateway временно недоступен, повторите позже' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function readRustProblem(response: Response) {
  const mediaType = response.headers.get('Content-Type')?.split(';')[0].trim();
  if (mediaType !== PROBLEM_JSON) return null;
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  if (!body || typeof body !== 'object') return null;
  return body as {
    code?: unknown;
    reason?: unknown;
    detail?: unknown;
    retryAfterSeconds?: unknown;
  };
}
