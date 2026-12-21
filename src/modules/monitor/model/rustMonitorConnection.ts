import { actionChannel } from './rustActionChannel';
import type { ActionArg } from '@/shared/contracts/rust/ActionArg';
import { logoutToLogin } from '@/core/access';
import type { TagFrame } from '@/shared/contracts/rust/TagFrame';
import type { ServerFrame } from '@/shared/contracts/rust/ServerFrame';
import { publishTrends } from './rustTrendFeed';
import { encodeClientFrame } from './rustClientFrame';
import {
  KEEPALIVE_MS,
  WS_CLOSE_ACCESS_REVOKED,
  WS_CLOSE_SESSION_ENDED,
  WS_TICKET_PARAM,
} from '@/shared/contracts/rust/constants';
import {
  openMonitorSession,
  closeMonitorSession,
  monitorTicket,
  MonitorFailure,
} from '../api/rustMonitor';

export type Feed = { release: number; values: ReadonlyMap<string, TagFrame>; generation: number };
export type ConnectionState = { feed?: Feed; message?: string; stopped?: boolean };

function validTag(t: TagFrame) {
  return (
    typeof t?.path === 'string' &&
    !!t.path &&
    (t.quality === 'good' || t.quality === 'bad') &&
    (t.value === null ||
      typeof t.value === 'string' ||
      typeof t.value === 'boolean' ||
      Number.isFinite(t.value)) &&
    (t.internal === undefined || typeof t.internal === 'boolean') &&
    (t.ts === undefined || Number.isSafeInteger(t.ts))
  );
}

function validSelection(id: string, paths?: string[]) {
  return (
    typeof id === 'string' &&
    id.length > 0 &&
    (paths === undefined ||
      (Array.isArray(paths) && paths.every((path) => typeof path === 'string' && path.length > 0)))
  );
}

function validTags(frame: ServerFrame) {
  return (
    (frame?.type !== 'snapshot' && frame?.type !== 'update') ||
    (Array.isArray(frame.tags) && frame.tags.every(validTag))
  );
}

function handleClose(
  code: number,
  reason: string,
  notify: (state: ConnectionState) => void,
  pause: (message: string, minimum?: number) => void,
) {
  if (code === WS_CLOSE_SESSION_ENDED) {
    void logoutToLogin();
    notify({ stopped: true, message: 'Сеанс завершён' });
    return;
  }
  if (code === WS_CLOSE_ACCESS_REVOKED || code === 1000 || reason === 'project_stopped') {
    notify({
      stopped: true,
      message:
        code === WS_CLOSE_ACCESS_REVOKED
          ? 'Доступ к проекту отозван'
          : reason === 'project_stopped'
            ? 'Проект остановлен'
            : 'Сеанс монитора закрыт',
    });
    return;
  }
  pause('Связь прервана. Переподключение…', code === 1013 ? 5000 : 0);
}

/** Один владелец сеанса. Старые сокеты и незавершённые HTTP-запросы не обновляют новый проект. */
export function connectMonitor(
  projectId: number,
  wsOrigin: string,
  notify: (state: ConnectionState) => void,
) {
  let disposed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0;
  let generation = 0;
  let active: (expected: number) => boolean = () => false;
  let execute: ReturnType<typeof actionChannel>['execute'] = async () => {
    throw new Error('Нет подключения');
  };
  let disconnect = () => {};
  let select: (id: string, paths?: string[]) => void;
  let sceneId = '';
  function pause(message: string, minimum = 0) {
    if (disposed) return;
    notify({ message });
    const delay = Math.max(minimum, Math.min(30000, 1000 * 2 ** attempts++));
    retry = setTimeout(start, delay);
  }
  async function start() {
    let sessionId: string | undefined;
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let closed = false;
    let animation = 0;
    let release = 0;
    let ready = false;
    let interest: Set<string> | undefined;
    let last = Date.now();
    const values = new Map<string, TagFrame>();
    const pending = new Map<string, TagFrame>();
    function stop() {
      if (closed) return;
      closed = true;
      channel.cancel();
      clearInterval(timer);
      cancelAnimationFrame(animation);
      if (socket && socket.readyState < 2) socket.close();
      if (sessionId) closeMonitorSession(sessionId);
      values.clear();
      pending.clear();
    }
    disconnect = stop;
    const send = (frame: string) => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(frame);
    };
    const channel = actionChannel(send);
    active = (expected) =>
      !closed && ready && expected === generation && socket?.readyState === WebSocket.OPEN;
    execute = channel.execute;
    function flush() {
      animation = 0;
      if (closed || !ready) return;
      for (const [path, tag] of pending) values.set(path, tag);
      pending.clear();
      notify({ feed: { release, generation, values: new Map(values) } });
    }
    function reset() {
      channel.cancel();
      ready = false;
      interest = undefined;
      values.clear();
      pending.clear();
      cancelAnimationFrame(animation);
      animation = 0;
    }
    function subscribe() {
      if (sceneId) send(encodeClientFrame({ type: 'subscribeScene', sceneId }));
    }
    select = (id, paths) => {
      if (!ready || closed || !validSelection(id, paths)) return;
      if (sceneId !== id) {
        // После смены фильтра значения вне прежней схемы устарели.
        if (sceneId) {
          values.clear();
          pending.clear();
          cancelAnimationFrame(animation);
          flush();
        }
        interest = undefined;
        sceneId = id;
        subscribe();
      }
      if (paths) {
        // Снимок охватывает весь проект. Оставляем только адреса загруженной схемы.
        interest = new Set(paths);
        for (const map of [values, pending])
          for (const path of map.keys()) if (!interest.has(path)) map.delete(path);
        if (!animation) animation = requestAnimationFrame(flush);
      }
    };
    function invalid() {
      stop();
      pause('Нет актуальных данных. Переподключение…');
    }
    try {
      const session = await openMonitorSession(projectId);
      if (closed) {
        closeMonitorSession(session.sessionId);
        return;
      }
      sessionId = session.sessionId;
      release = session.releaseNo;
      const ticket = await monitorTicket();
      if (closed) return;
      const url = new URL(session.wsPath, wsOrigin);
      url.searchParams.set(WS_TICKET_PARAM, ticket);
      socket = new WebSocket(url.toString());
      last = Date.now();
      let ping = last;
      timer = setInterval(() => {
        const now = Date.now();
        if (now - last > KEEPALIVE_MS * 3) {
          invalid();
          return;
        }
        if (now - ping >= 20000) {
          send(encodeClientFrame({ type: 'ping' }));
          ping = now;
        }
      }, 1000);
      socket.onmessage = ({ data }) => {
        if (closed) return;
        let frame: ServerFrame;
        try {
          frame = JSON.parse(data);
        } catch {
          return invalid();
        }
        if (frame?.type === 'actionResult') {
          channel.receive(frame);
          return;
        }
        if (!validTags(frame)) return invalid();
        if (frame?.type === 'releaseChanged' || frame?.type === 'snapshot') {
          if (!Number.isSafeInteger(frame.releaseNo) || frame.releaseNo < 1) return invalid();
          reset();
          release = frame.releaseNo;
          last = Date.now();
          if (frame.type === 'releaseChanged') {
            notify({ message: 'Обновление выпуска…' });
            return;
          }
          generation++;
          ready = true;
          attempts = 0;
          subscribe();
        }
        if (!ready || (frame?.type !== 'snapshot' && frame?.type !== 'update')) return;
        last = Date.now();
        publishTrends(projectId, frame.tags);
        for (const tag of frame.tags)
          if (!interest || interest.has(tag.path)) pending.set(tag.path, tag);
        if (frame.type === 'update' && !pending.size) return;
        if (!animation) animation = requestAnimationFrame(flush);
      };
      socket.onclose = ({ code, reason }) => {
        if (closed) return;
        stop();
        handleClose(code, reason, notify, pause);
      };
    } catch (error) {
      if (closed) return;
      stop();
      if (error instanceof MonitorFailure) {
        if ([401, 403, 404, 409].includes(error.status)) {
          notify({
            stopped: true,
            message: error.message,
          });
          return;
        }
        pause(error.message, Math.max(error.delay, error.status === 429 ? 5000 : 0));
        return;
      }
      pause('Не удалось подключиться. Повторяем…');
    }
  }
  void start();
  return {
    active: (expected: number) => active(expected),
    async action(expected: number, id: string, args: ActionArg[]) {
      if (!active(expected))
        throw new Error('Выпуск или подключение изменились. Команда не отправлена.');
      return execute(id, args);
    },
    select: (id: string, paths?: string[]) => select(id, paths),
    close() {
      disposed = true;
      clearTimeout(retry);
      disconnect();
    },
  };
}
