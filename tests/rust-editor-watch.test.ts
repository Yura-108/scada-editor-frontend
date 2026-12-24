import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EditorWatch } from '@/shared/api/editorWatch';

const scene = { kind: 'scene', id: 12 } as const;
const sockets: Socket[] = [];
class Socket {
  readyState = 0;
  sent: unknown[] = [];
  onmessage?: (e: { data: string }) => void;
  onopen?: () => void;
  onclose?: (e: { code: number }) => void;
  constructor(readonly url: URL) {
    sockets.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  close(code = 1000) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
  receive(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
}
const advance = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
function setup() {
  const client = new EditorWatch();
  const logout = vi.fn();
  const stop = client.start('wss://gateway.test', logout);
  const notify = vi.fn();
  const remove = client.watch(scene, notify);
  return { client, logout, stop, notify, remove };
}
beforeEach(() => {
  vi.useFakeTimers();
  sockets.length = 0;
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ ticket: 'token ' + sockets.length })),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shares a connection, replaces watch sets and stops ping after the last unsubscribe', async () => {
  const { client, remove } = setup();
  const second = client.watch(scene, vi.fn());
  const others = (['projectSettings', 'template', 'dataTable'] as const).map((kind) => ({
    kind,
    id: 12,
  }));
  const release = others.map((doc) => client.watch(doc, vi.fn()));
  await advance();
  const [ws] = sockets;
  expect(ws.url.href).toBe('wss://gateway.test/ws/editor?ticket=token+0');
  ws.open();
  remove();
  expect(ws.sent).toEqual([{ type: 'watch', documents: [scene, ...others] }]);
  second();
  expect(ws.sent.at(-1)).toEqual({ type: 'watch', documents: others });
  await advance(20000);
  expect(ws.sent.at(-1)).toEqual({ type: 'ping' });
  release.forEach((fn) => fn());
  expect(ws.readyState).toBe(3);
  await advance(60000);
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('keeps only the latest subscribed version and treats loss of access as terminal', async () => {
  const { client, notify } = setup();
  await advance();
  const [ws] = sockets;
  ws.open();
  ws.onmessage?.({ data: '{' });
  const version = { type: 'version', document: scene, version: { versionNo: 3, kind: 'system' } };
  ws.receive({ ...version, document: { kind: 'template', id: 12 } });
  ws.receive({ ...version, version: { versionNo: '5', kind: 'manual' } });
  ws.receive(version);
  ws.receive({ ...version, version: { versionNo: 2, kind: 'manual' } });
  expect(client.latest(scene)).toEqual(version);
  expect(notify).toHaveBeenCalledTimes(1);
  const gone = { type: 'gone', document: scene, reason: 'no_access' };
  ws.receive(gone);
  ws.receive({ ...version, version: { versionNo: 4, kind: 'manual' } });
  expect(client.latest(scene)).toEqual(gone);
});
it.each([
  [1001, 1000],
  [1013, 30000],
])('resubscribes with a fresh ticket after %i', async (code, delay) => {
  setup();
  await advance();
  sockets[0].open();
  sockets[0].close(code);
  await advance(delay - 1);
  expect(fetch).toHaveBeenCalledTimes(1);
  await advance(1);
  expect(sockets[1].url.searchParams.get('ticket')).toBe('token 1');
  sockets[1].open();
  expect(sockets[1].sent).toEqual([{ type: 'watch', documents: [scene] }]);
});
it('logs out on 4401 without reconnecting', async () => {
  const { logout } = setup();
  await advance();
  sockets[0].close(4401);
  await advance(60000);
  expect(logout).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledOnce();
});
it('leaves 401 to the global login interceptor', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 401 }));
  setup();
  await advance(60000);
  expect(fetch).toHaveBeenCalledOnce();
  expect(sockets).toHaveLength(0);
});
it('does not open a socket for a cancelled subscription', async () => {
  const { stop } = setup();
  stop();
  await advance();
  expect(sockets).toHaveLength(0);
});
