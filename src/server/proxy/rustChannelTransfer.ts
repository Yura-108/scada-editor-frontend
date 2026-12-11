import { NextResponse, type NextRequest } from 'next/server';
import { badPath, parsePathSegment } from './editorHistoryProxy';
import { proxyRustChannel, rustChannelWriteDenied } from './rustChannelProxy';

const MAX_IMPORT_BYTES = 32 * 1024 * 1024;

const importTooLarge = () =>
  NextResponse.json({ message: 'Размер запроса импорта превышает 32 МиБ' }, { status: 413 });

async function readImportBody(request: NextRequest): Promise<ArrayBuffer | NextResponse> {
  if (Number(request.headers.get('Content-Length')) > MAX_IMPORT_BYTES) return importTooLarge();
  if (!request.body) return badPath('Не передан файл импорта');

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_IMPORT_BYTES) {
        await reader.cancel();
        return importTooLarge();
      }
      chunks.push(value);
    }
  } catch {
    return badPath('Не удалось прочитать данные импорта');
  } finally {
    reader.releaseLock();
  }
  const data = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return data.buffer;
}

export async function rustChannelImport(request: NextRequest) {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const type = request.headers.get('Content-Type');
  if (type?.split(';')[0].trim().toLowerCase() !== 'multipart/form-data') {
    return NextResponse.json({ message: 'Для импорта нужен multipart/form-data' }, { status: 415 });
  }
  const body = await readImportBody(request);
  if (body instanceof NextResponse) return body;
  return proxyRustChannel(request, '/import/cdbx', {
    method: 'POST',
    headers: { 'Content-Type': type },
    body,
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(120_000)]),
  });
}

export async function rustChannelDeleteImport(
  request: NextRequest,
  { params }: { params: Promise<Record<string, string | string[]>> },
) {
  const denied = rustChannelWriteDenied(request);
  if (denied) return denied;
  const current = await params;
  const site = parsePathSegment(current.site);
  const project = parsePathSegment(current.project);
  if (site === null || project === null) return badPath('Нужны площадка и проект');
  return proxyRustChannel(request, `/import/${site}/${project}`, { method: 'DELETE' });
}

export async function rustChannelExport(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const root = search.get('root');
  const controllerId = search.get('controllerId');
  const endpoint = search.get('endpoint');
  if (!root || !controllerId || !endpoint) return badPath('Укажите корень, контроллер и его адрес');

  const query = new URLSearchParams({ root, controllerId, endpoint });
  return proxyRustChannel(request, `/export/gateway?${query}`, {
    headers: { Accept: 'text/plain, application/problem+json' },
  });
}

export async function rustChannelResync(request: NextRequest) {
  return (
    rustChannelWriteDenied(request) ??
    proxyRustChannel(request, '/tag-settings/resync', { method: 'POST' })
  );
}
