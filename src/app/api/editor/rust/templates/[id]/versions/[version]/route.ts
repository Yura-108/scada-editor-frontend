import { NextResponse, type NextRequest } from 'next/server';
import { badPath, parseId } from '@/server/proxy/editorHistoryProxy';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { proxyRustRead } from '@/server/proxy/rustReadProxy';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; version: string }> },
) {
  if (!rustGatewayEnabled()) return new NextResponse(null, { status: 404 });

  const { id, version } = await params;
  const templateId = parseId(id);
  const versionNo = parseId(version);
  if (templateId === null || templateId < 1 || versionNo === null || versionNo < 1)
    return badPath('Неверный шаблон или номер версии');

  return proxyRustRead(request, `/editor/templates/${templateId}/versions/${versionNo}`);
}
