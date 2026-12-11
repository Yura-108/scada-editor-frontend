import type { NextRequest } from 'next/server';
import type { JournalEntry } from '@/shared/contracts/rust/JournalEntry';
import { badPath } from './editorHistoryProxy';
import {
  asPositiveId,
  proxyRustChannel,
  readChannelList,
  rustChannelWriteDenied,
} from './rustChannelProxy';

type BatchContext = { params: Promise<Record<string, string | string[]>> };
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function journalTimestamp(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  // Старый фронтенд передаёт время в UTC без суффикса. Rust требует RFC 3339.
  const iso = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`;
  const millis = Date.parse(iso);
  return Number.isNaN(millis) ? null : new Date(millis).toISOString();
}

function adaptJournal(data: unknown) {
  return readChannelList<JournalEntry>(data, 'entries').map((entry) => ({
    backend: 'rust',
    id: entry.id,
    userName: entry.login,
    entityType: entry.command.endsWith('_NODE') ? 'NODE' : 'PARAM',
    entityId: null,
    commandType: entry.command,
    path: entry.path,
    payload: null,
    undoPayload: null,
    createdAt: entry.createdAt,
    batchId: entry.batchId,
    sequence: entry.sequence,
    undoneAt: entry.undoneAt,
    undoes: entry.undoes,
  }));
}

export async function rustChannelJournal(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const from = journalTimestamp(params.get('from'));
  const to = journalTimestamp(params.get('to'));
  if (!from || !to || from > to) return badPath('Укажите корректный период журнала');
  const query = new URLSearchParams({ from, to });
  return proxyRustChannel(request, `/journal?${query}`, {}, adaptJournal);
}

async function batchIdOf({ params }: BatchContext) {
  const { batchId } = await params;
  return typeof batchId === 'string' && UUID.test(batchId) ? batchId : null;
}

export async function rustChannelJournalBatch(request: NextRequest, context: BatchContext) {
  const batchId = await batchIdOf(context);
  if (!batchId) return badPath('Неверный номер операции');
  return proxyRustChannel(request, `/journal/batches/${batchId}`, {}, adaptJournal);
}

export async function rustChannelUndo(request: NextRequest) {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const input: unknown = await request.json().catch(() => null);
  const values = Array.isArray(input) ? input : [input];
  const ids = values.map(asPositiveId);
  if (!ids.length || ids.length > 1000 || ids.some((id) => !id)) {
    return badPath('Укажите от 1 до 1000 номеров записей для отмены');
  }
  return proxyRustChannel(request, '/undo', { method: 'POST', body: JSON.stringify({ ids }) });
}

export async function rustChannelUndoBatch(request: NextRequest, context: BatchContext) {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const batchId = await batchIdOf(context);
  if (!batchId) return badPath('Неверный номер операции');
  return proxyRustChannel(request, `/undo/batches/${batchId}`, { method: 'POST' });
}
