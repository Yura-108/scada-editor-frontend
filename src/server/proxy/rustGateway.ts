import { rustProblemOf } from '@/shared/api/rustProblem';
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

  const signal = init.signal ?? AbortSignal.timeout(10_000);
  const send = () =>
    fetch(`${gateway.replace(/\/+$/, '')}${API_PREFIX}${path}`, {
      ...init,
      headers,
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
  const first = await send();
  if (first.status !== 503) return first;

  const { delay, response } = await dependencyResponse(first);
  // Повторяем только чтение в рамках исходного таймаута, оставляем время на сам ответ.
  if (
    delay !== null &&
    delay <= 5 &&
    (init.method ?? 'GET') === 'GET' &&
    (path.startsWith('/editor/') || path.startsWith('/channel/'))
  ) {
    await new Promise((resolve) => setTimeout(resolve, delay * 1000));
    signal.throwIfAborted();
    const second = await send();
    return second.status === 503 ? (await dependencyResponse(second)).response : second;
  }
  return response;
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

async function dependencyResponse(response: Response) {
  const unchanged = { response, delay: null };
  const problem = rustProblemOf(await readRustProblem(response));
  if (problem?.code !== 'service_unavailable' || problem.reason !== 'dependency_unavailable')
    return unchanged;
  const header = response.headers.get('Retry-After');
  const seconds = problem.retryAfterSeconds;
  const values = [header && /^\d+$/.test(header) ? Number(header) : null, seconds].filter(
    (value): value is number =>
      typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
  );
  if (!values.length) return unchanged;
  const delay = Math.max(...values);
  if (seconds === delay && header === String(delay)) return { response, delay };
  // Часть клиентов читает только JSON. Если шлюз прислал одну подсказку, дополняем вторую.
  return {
    delay,
    response: Response.json(
      { ...problem, retryAfterSeconds: delay },
      { status: 503, headers: { 'Content-Type': PROBLEM_JSON, 'Retry-After': String(delay) } },
    ),
  };
}
