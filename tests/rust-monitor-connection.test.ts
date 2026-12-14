import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import {
  connectMonitor,
  type ConnectionState,
} from '@/modules/monitor/model/rustMonitorConnection';
import {
  openMonitorSession,
  monitorTicket,
  closeMonitorSession,
  MonitorFailure,
} from '@/modules/monitor/api/rustMonitor';

const wsOrigin = 'wss://gateway.test:8443';
vi.mock('@/modules/monitor/api/rustMonitor', () => ({
  openMonitorSession: vi.fn(),
  closeMonitorSession: vi.fn(),
  monitorTicket: vi.fn(),
  MonitorFailure: class extends Error {
    constructor(
      readonly status: number,
      message: string,
    ) {
      super(message);
    }
  },
}));
const sockets: Socket[] = [];
class Socket {
  static OPEN = 1;
  readyState = 1;
  send = vi.fn();
  close = vi.fn();
  onmessage?: (e: { data: string }) => void;
  onclose?: (e: { code: number; reason: string }) => void;
  constructor(readonly url: string) {
    sockets.push(this);
  }
  frame(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
}
const tag = { path: 'a', quality: 'good', value: 1 };
const session = { sessionId: 'a', wsPath: '/ws/runtime/a', releaseNo: 4 };
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => setTimeout(fn, 1));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.mocked(openMonitorSession).mockResolvedValue(session);
  vi.mocked(monitorTicket).mockResolvedValue('a+b');
});
afterEach(() => {
  sockets.length = 0;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('применяет последний кадр, очищает старый выпуск и возобновляет подписку', async () => {
  let state: ConnectionState = {};
  const connection = connectMonitor(1, wsOrigin, (s) => {
    state = s;
  });
  await vi.advanceTimersByTimeAsync(0);
  const socket = sockets[0];
  expect(socket.url).toBe('wss://gateway.test:8443/ws/runtime/a?ticket=a%2Bb');
  socket.frame({ type: 'snapshot', releaseNo: 4, tags: [tag] });
  socket.frame({ type: 'update', tags: [{ ...tag, value: 2 }] });
  await vi.advanceTimersByTimeAsync(2);
  expect(state.feed?.values.get('a')?.value).toBe(2);
  connection.select('7?x=а', ['a']);
  socket.frame({ type: 'update', tags: [{ ...tag, path: 'other' }] });
  await vi.advanceTimersByTimeAsync(2);
  expect(state.feed?.values.has('other')).toBe(false);
  socket.frame({ type: 'releaseChanged', releaseNo: 5 });
  expect(state.feed).toBeUndefined();
  socket.frame({ type: 'update', tags: [tag] });
  socket.frame({ type: 'snapshot', releaseNo: 5, tags: [] });
  await vi.advanceTimersByTimeAsync(2);
  expect(state.feed?.values.size).toBe(0);
  expect(state.feed?.release).toBe(5);
  expect(socket.send).toHaveBeenCalledTimes(2);
  expect(socket.send).toHaveBeenLastCalledWith(
    JSON.stringify({ type: 'subscribeScene', sceneId: '7?x=а' }),
  );
  for (let i = 0; i < 4; i++) {
    socket.frame({ type: 'update', tags: [tag] });
    await vi.advanceTimersByTimeAsync(5000);
  }
  expect(socket.send).toHaveBeenLastCalledWith('{"type":"ping"}');
  connection.close();
  expect(closeMonitorSession).toHaveBeenCalledWith('a');
});
it('при обрыве получает новый сеанс и билет, игнорирует запоздалый кадр', async () => {
  const notify = vi.fn();
  const connection = connectMonitor(1, wsOrigin, notify);
  await vi.advanceTimersByTimeAsync(0);
  sockets[0].onclose?.({ code: 1001, reason: 'idle' });
  await vi.advanceTimersByTimeAsync(1100);
  expect(openMonitorSession).toHaveBeenCalledTimes(2);
  expect(monitorTicket).toHaveBeenCalledTimes(2);
  sockets[0].frame({ type: 'snapshot', releaseNo: 1, tags: [tag] });
  await vi.advanceTimersByTimeAsync(10);
  expect(notify).toHaveBeenCalledTimes(1);
  connection.close();
});
it.each([
  [1001, 'project_stopped'],
  [4403, 'no_project_access'],
] as const)('не повторяет подключение после %s', async (code, reason) => {
  const notify = vi.fn();
  const connection = connectMonitor(1, wsOrigin, notify);
  await vi.advanceTimersByTimeAsync(0);
  sockets[0].onclose?.({ code, reason });
  await vi.advanceTimersByTimeAsync(60000);
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ stopped: true }));
  expect(openMonitorSession).toHaveBeenCalledTimes(1);
  connection.close();
});
it('показывает причину конфликта без повторов и запроса билета', async () => {
  const message = 'Проект 27 не назначен ни одному экземпляру runtime';
  vi.mocked(openMonitorSession).mockRejectedValueOnce(new MonitorFailure(409, message, 0));
  const notify = vi.fn();
  const connection = connectMonitor(27, wsOrigin, notify);
  await vi.advanceTimersByTimeAsync(60000);
  expect(notify).toHaveBeenCalledWith({ stopped: true, message });
  expect(openMonitorSession).toHaveBeenCalledTimes(1);
  expect(monitorTicket).not.toHaveBeenCalled();
  connection.close();
});

it('закрывает сеанс, созданный после ухода с экрана', async () => {
  const connection = connectMonitor(1, wsOrigin, vi.fn());
  connection.close();
  await vi.advanceTimersByTimeAsync(0);
  expect(closeMonitorSession).toHaveBeenCalledWith('a');
  expect(monitorTicket).not.toHaveBeenCalled();
});
