import { rustPayloadTooLarge } from '@/server/proxy/rustPayload';
import { DOCUMENT_BODY_LIMIT_BYTES } from '@/shared/contracts/rust/constants';

export async function readRustSaveBody(request: Request): Promise<string | Response> {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    return Response.json({ message: 'Сохранение принимает документ JSON' }, { status: 415 });
  }
  if (Number(request.headers.get('Content-Length')) > DOCUMENT_BODY_LIMIT_BYTES)
    return rustPayloadTooLarge(DOCUMENT_BODY_LIMIT_BYTES);
  if (!request.body) return Response.json({ message: 'Документ не передан' }, { status: 400 });

  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunks: string[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > DOCUMENT_BODY_LIMIT_BYTES) {
        await reader.cancel();
        return rustPayloadTooLarge(DOCUMENT_BODY_LIMIT_BYTES);
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
  } catch {
    return Response.json({ message: 'Не удалось прочитать документ' }, { status: 400 });
  } finally {
    reader.releaseLock();
  }
  return chunks.join('');
}
