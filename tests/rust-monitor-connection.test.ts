import { encodeClientFrame } from '@/modules/monitor/model/rustClientFrame';
import type { ClientFrame } from '@/shared/contracts/rust/ClientFrame';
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
it('сопоставляет actionResult только со своим requestId, не повторяет при смене выпуска', async () => {
  const connection = connectMonitor(1, wsOrigin, () => {});
  await vi.advanceTimersByTimeAsync(0);
  const socket = sockets[0];
  socket.frame({ type: 'snapshot', releaseNo: 4, tags: [] });
  const request = connection.action(1, '8/tank#act', [{ name: 'v', value: 0 }]);
  const sent = JSON.parse(socket.send.mock.calls[0][0]);
  expect(sent).toMatchObject({
    type: 'action',
    actionId: '8/tank#act',
    args: [{ name: 'v', value: 0 }],
  });
  expect(sent.requestId.length).toBeLessThanOrEqual(64);
  socket.frame({ type: 'actionResult', requestId: 'other', status: 'failed' });
  await expect(connection.action(1, 'another', [])).rejects.toThrow('Дождитесь');
  socket.frame({ type: 'actionResult', requestId: sent.requestId, status: 'ok', results: [] });
  await expect(request).resolves.toMatchObject({ status: 'ok' });
  const waiting = connection.action(1, '8/tank#act', []);
  socket.frame({ type: 'releaseChanged', releaseNo: 5 });
  await expect(waiting).rejects.toThrow('могла выполниться');
  socket.frame({ type: 'snapshot', releaseNo: 5, tags: [] });
  await expect(connection.action(1, '8/tank#act', [])).rejects.toThrow('не отправлена');
  expect(socket.send).toHaveBeenCalledTimes(2);
  connection.close();
});
it('обрыв соединения оставляет исход неизвестным', async () => {
  const connection = connectMonitor(1, wsOrigin, () => {});
  await vi.advanceTimersByTimeAsync(0);
  const socket = sockets[0];
  socket.frame({ type: 'snapshot', releaseNo: 4, tags: [] });
  const waiting = connection.action(1, 'act', []);
  socket.onclose?.({ code: 1006, reason: '' });
  await expect(waiting).rejects.toThrow('не подтверждён');
  connection.close();
});

const subscription = { type: 'subscribeScene', sceneId: '7?танк=Б' } as const;
const action = { type: 'action', requestId: 'r', actionId: '7/tank#start' } as const;

it.each([
  { ...subscription, sceneId: null },
  { ...subscription, tags: null },
  { ...subscription, tags: [null] },
  { ...subscription, tags: Array(1001).fill('a') },
  { ...subscription, extra: true },
  { ...action, actionId: null },
  { ...action, requestId: null },
  { ...action, requestId: '' },
  { ...action, requestId: 'я'.repeat(65) },
  { ...action, args: null },
  { ...action, args: [null] },
  { ...action, args: [{ name: 'a', value: null }] },
  { ...action, args: [{ name: 'a', value: Infinity }] },
  { ...action, args: Array(33).fill({ name: 'a', value: 0 }) },
  { ...action, args: [{ name: 'a', value: 'я'.repeat(2048) }] },
])('не сериализует неверный кадр №%#', (frame) => {
  expect(() => encodeClientFrame(frame as unknown as ClientFrame)).toThrow('не отправлена');
});
it('опускает необязательные поля и сохраняет нулевые значения', () => {
  expect(JSON.parse(encodeClientFrame({ ...subscription, tags: undefined }))).toEqual(subscription);
  expect(JSON.parse(encodeClientFrame(action))).toEqual(action);
  const tags = Array.from({ length: 1000 }, (_, i) => 't' + i);
  expect(JSON.parse(encodeClientFrame({ ...subscription, tags })).tags).toEqual(tags);
  const args = [
    { name: 'a', value: false },
    { name: 'b', value: 0 },
    { name: 'c', value: '' },
  ];
  expect(JSON.parse(encodeClientFrame({ ...action, args })).args).toEqual(args);
});
it('до отправки отклоняет некорректное действие и сразу принимает следующее', async () => {
  const connection = connectMonitor(1, wsOrigin, vi.fn());
  await vi.advanceTimersByTimeAsync(0);
  const socket = sockets[0];
  socket.frame({ type: 'snapshot', releaseNo: 4, tags: [] });
  await expect(connection.action(1, 'start', null as never)).rejects.toThrow('не отправлена');
  await expect(connection.action(1, null as never, [])).rejects.toThrow('не отправлена');
  expect(socket.send).not.toHaveBeenCalled();
  const request = connection.action(1, 'start', []);
  const { requestId } = JSON.parse(socket.send.mock.calls[0][0]);
  socket.frame({ type: 'actionResult', requestId, status: 'ok', results: [] });
  await expect(request).resolves.toMatchObject({ status: 'ok' });
  connection.close();
});
it('сохраняет подписку при ошибочном выборе и принимает null тега после переподключения', async () => {
  let state: ConnectionState = {};
  const connection = connectMonitor(1, wsOrigin, (s) => {
    state = s;
  });
  await vi.advanceTimersByTimeAsync(0);
  sockets[0].frame({ type: 'snapshot', releaseNo: 4, tags: [tag] });
  connection.select(subscription.sceneId, ['a']);
  connection.select(null as never);
  connection.select('other', null as never);
  expect(sockets[0].send).toHaveBeenCalledTimes(1);
  sockets[0].onclose?.({ code: 1001, reason: 'idle' });
  await vi.advanceTimersByTimeAsync(1100);
  const bad = { ...tag, value: null, quality: 'bad' };
  sockets[1].frame({ type: 'snapshot', releaseNo: 4, tags: [bad] });
  await vi.advanceTimersByTimeAsync(2);
  expect(sockets[1].send).toHaveBeenCalledWith(JSON.stringify(subscription));
  expect(state.feed?.values.get('a')).toEqual(bad);
  connection.close();
});
it('не подписывается после повреждённого снимка', async () => {
  const connection = connectMonitor(1, wsOrigin, vi.fn());
  await vi.advanceTimersByTimeAsync(0);
  const socket = sockets[0];
  socket.frame({ type: 'snapshot', releaseNo: 4, tags: [] });
  connection.select('a');
  socket.frame({ type: 'snapshot', releaseNo: 5, tags: null });
  expect(socket.send).toHaveBeenCalledTimes(1);
  expect(connection.active(2)).toBe(false);
  expect(socket.close).toHaveBeenCalled();
  connection.close();
});
