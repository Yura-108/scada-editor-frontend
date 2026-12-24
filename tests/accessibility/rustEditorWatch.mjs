import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

export async function mockEditorWatch(context) {
  let socket,
    documents = [];
  await context.routeWebSocket('**/*', (ws) => {
    if (!ws.url().endsWith('/ws/editor?ticket=fixture')) return ws.close();
    ws.onMessage((raw) => {
      const frame = JSON.parse(raw);
      if (frame.type === 'watch') {
        socket = ws;
        documents = frame.documents;
      }
    });
  });
  async function send(kind, id, frame) {
    const watching = () => documents.some((d) => d.kind === kind && d.id === id);
    for (let i = 0; i < 100 && !watching(); i++) await wait(30);
    assert.ok(watching(), 'Нет подписки на ' + kind + ' ' + id);
    socket.send(JSON.stringify({ ...frame, document: { kind, id } }));
  }
  return {
    version: (kind, id, versionNo) =>
      send(kind, id, {
        type: 'version',
        version: { versionNo, kind: 'manual', author: 'ivanov', createdAt: '2026-12-23T09:15:00Z' },
      }),
    deleted: (kind, id) => send(kind, id, { type: 'gone', reason: 'deleted' }),
  };
}
