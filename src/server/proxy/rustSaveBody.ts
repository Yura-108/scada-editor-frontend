import { DOCUMENT_BODY_LIMIT_BYTES } from '@/shared/contracts/rust/constants';

export async function readRustSaveBody(request: Request): Promise<string | Response> {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    return Response.json({ message: 'Сохранение принимает документ JSON' }, { status: 415 });
  }
  const tooLarge = () => Response.json({ message: 'Документ превышает 16 МиБ' }, { status: 413 });
  if (Number(request.headers.get('Content-Length')) > DOCUMENT_BODY_LIMIT_BYTES) return tooLarge();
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
        return tooLarge();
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
