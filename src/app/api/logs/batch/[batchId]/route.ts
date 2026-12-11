import { rustChannelUndoBatch, rustChannelJournalBatch } from '@/server/proxy/rustChannelJournal';
import { protectedRoute } from '@/server/auth/protected';
import { backendErrorResponse } from '@/server/proxy/backendProxy';
import { NextRequest, NextResponse } from 'next/server';
import { badPath, parsePathSegment } from '@/server/proxy/editorHistoryProxy';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';

// Отмена всего пакета изменений разом (устройство + связанные параметры).
// Проксирует запрос на бэкенд: POST /api/channel/undo/batch/{batchId}
export const POST = protectedRoute(async (_req: NextRequest, { token, params }) => {
  try {
    const batchId = parsePathSegment(params.batchId);
    if (batchId === null) return badPath('Неверный batchId');

    const response = await fetch(`${BACKEND_URL}/api/channel/undo/batch/${batchId}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });

    // Причина отказа уходит клиенту как есть, а не в console.log сервера.
    if (!response.ok) return backendErrorResponse(response);

    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data);
  } catch (error) {
    console.error('Route Error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}, rustChannelUndoBatch);

export const GET = protectedRoute(
  async () =>
    NextResponse.json({ message: 'Чтение операции недоступно для Java' }, { status: 501 }),
  rustChannelJournalBatch,
);
