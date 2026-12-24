import {
  EDITOR_WS,
  WATCH_DOCUMENTS_MAX,
  EDITOR_CLIENT_FRAME_MAX_BYTES,
} from '@/shared/contracts/rust/constants';
import type { DocumentKey } from '@/shared/contracts/rust/DocumentKey';
import type { EditorServerFrame } from '@/shared/contracts/rust/EditorServerFrame';
import type { EditorClientFrame } from '@/shared/contracts/rust/EditorClientFrame';

type Entry = { document: DocumentKey; listeners: Set<() => void>; frame?: EditorServerFrame };
const key = ({ kind, id }: DocumentKey) => kind + ':' + id;

function parse(data: unknown): EditorServerFrame | undefined {
  if (typeof data !== 'string') return;
  let f: EditorServerFrame;
  try {
    f = JSON.parse(data);
  } catch {
    return;
  }
  if (
    !Number.isSafeInteger(f?.document?.id) ||
    f.document.id < 1 ||
    typeof f.document.kind !== 'string'
  )
    return;
  if (f.type === 'gone' && (f.reason === 'deleted' || f.reason === 'no_access')) return f;
  if (f.type !== 'version') return;
  const v = f.version;
  if (
    Number.isSafeInteger(v?.versionNo) &&
    v.versionNo > 0 &&
    ['manual', 'restore', 'system', 'autosave'].includes(v.kind) &&
    (v.author === undefined || typeof v.author === 'string')
  )
    return f;
}

async function ticket(signal: AbortSignal) {
  const response = await fetch('/api/auth/ws-ticket', { method: 'POST', signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Не удалось получить билет редактора');
  const data = await response.json();
  if (typeof data?.ticket !== 'string' || !data.ticket) throw new Error('Нет билета редактора');
  return data.ticket as string;
}

// Один экземпляр на вкладку. Подписки на один документ разделяют последний кадр.
export class EditorWatch {
  private entries = new Map<string, Entry>();
  private origin?: string;
  private expired?: () => void;
  private socket?: WebSocket;
  private pending?: AbortController;
  private heartbeat?: ReturnType<typeof setInterval>;
  private retry?: ReturnType<typeof setTimeout>;
  private retryAt = 0;
  private delay = 1000;

  start(origin: string, expired: () => void) {
    this.origin = origin;
    this.expired = expired;
    this.update();
    return () => {
      this.origin = undefined;
      this.stop();
    };
  }
  watch(document: DocumentKey, listener: () => void) {
    const id = key(document);
    let entry = this.entries.get(id);
    if (!entry) {
      entry = { document, listeners: new Set() };
      this.entries.set(id, entry);
    }
    entry.listeners.add(listener);
    if (entry.listeners.size === 1) this.update();
    return () => {
      entry.listeners.delete(listener);
      if (!entry.listeners.size) {
        this.entries.delete(id);
        this.update();
      }
    };
  }
  latest(document: DocumentKey) {
    return this.entries.get(key(document))?.frame;
  }
  private stop() {
    this.pending?.abort();
    this.pending = undefined;
    clearTimeout(this.retry);
    this.retry = undefined;
    clearInterval(this.heartbeat);
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }
  private update() {
    if (!this.origin || !this.entries.size) {
      this.stop();
      return;
    }
    if (this.socket?.readyState === 1) {
      const documents = Array.from(this.entries.values(), (e) => e.document).slice(
        0,
        WATCH_DOCUMENTS_MAX,
      );
      this.send({ type: 'watch', documents });
    } else if (!this.socket && !this.pending && !this.retry) {
      const wait = this.retryAt - Date.now();
      if (wait > 0)
        this.retry = setTimeout(() => {
          this.retry = undefined;
          this.update();
        }, wait);
      else void this.connect(this.origin);
    }
  }
  private send(frame: EditorClientFrame) {
    const message = JSON.stringify(frame);
    if (
      this.socket?.readyState === 1 &&
      new TextEncoder().encode(message).length <= EDITOR_CLIENT_FRAME_MAX_BYTES
    )
      this.socket.send(message);
  }
  private disconnected(code: number) {
    this.stop();
    if (code === 4401) {
      this.origin = undefined;
      this.expired?.();
      return;
    }
    this.retryAt = Date.now() + (code === 1013 ? 30000 : this.delay);
    this.delay = Math.min(30000, this.delay * 2);
    this.update();
  }
  private async connect(origin: string) {
    const controller = new AbortController();
    this.pending = controller;
    try {
      const value = await ticket(controller.signal);
      if (controller.signal.aborted) return;
      this.pending = undefined;
      // 401 уже обрабатывается общим authInterceptor.
      if (value === null) {
        this.origin = undefined;
        return;
      }
      const url = new URL(EDITOR_WS, origin);
      url.searchParams.set('ticket', value);
      const socket = new WebSocket(url);
      this.socket = socket;
      socket.onopen = () => {
        if (socket !== this.socket) return;
        this.update();
        this.heartbeat = setInterval(() => this.send({ type: 'ping' }), 20000);
      };
      socket.onclose = (e) => {
        if (socket === this.socket) this.disconnected(e.code);
      };
      socket.onmessage = (e) => {
        if (socket !== this.socket) return;
        const frame = parse(e.data);
        if (!frame) return;
        const entry = this.entries.get(key(frame.document));
        if (!entry || entry.frame?.type === 'gone') return;
        this.delay = 1000;
        if (
          frame.type === 'version' &&
          entry.frame &&
          entry.frame.version.versionNo >= frame.version.versionNo
        )
          return;
        entry.frame = frame;
        entry.listeners.forEach((notify) => notify());
      };
    } catch {
      if (!controller.signal.aborted) this.disconnected(1006);
    }
  }
}

export const editorWatch = new EditorWatch();
export function documentGone(kind: DocumentKey['kind'], id: number) {
  return editorWatch.latest({ kind, id })?.type === 'gone';
}
