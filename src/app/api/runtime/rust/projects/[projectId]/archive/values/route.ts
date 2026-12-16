import type { NextRequest } from 'next/server';
import { rustGatewayEnabled } from '@/server/proxy/rustGateway';
import { proxyRustRead } from '@/server/proxy/rustReadProxy';
import { badPath } from '@/server/proxy/editorHistoryProxy';
import { ARCHIVE_TAGS_MAX, ARCHIVE_POINTS_MAX } from '@/shared/contracts/rust/constants';
import { z } from 'zod';
const stamp = z.iso.datetime({ offset: true });
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  if (!rustGatewayEnabled()) return new Response(null, { status: 404 });
  const { projectId } = await params;
  if (!/^[1-9]\d*$/.test(projectId) || !Number.isSafeInteger(Number(projectId)))
    return badPath('Некорректный проект');
  const query = request.nextUrl.searchParams;
  const tags = query.getAll('tag');
  if (!tags.length || tags.length > ARCHIVE_TAGS_MAX || tags.some((tag) => !tag.trim()))
    return badPath('Проверьте список тегов');
  const [from, ...extraFrom] = query.getAll('from');
  const [to, ...extraTo] = query.getAll('to');
  if (
    extraFrom.length ||
    extraTo.length ||
    !stamp.safeParse(from).success ||
    !stamp.safeParse(to).success ||
    !(Date.parse(from) < Date.parse(to))
  )
    return badPath('Неверный интервал архива');
  const [max, ...extraMax] = query.getAll('maxPoints');
  const out = new URLSearchParams({ from, to });
  for (const tag of tags) out.append('tag', tag);
  if (max !== undefined) {
    if (
      extraMax.length ||
      !/^\d+$/.test(max) ||
      Number(max) < 2 ||
      Number(max) > ARCHIVE_POINTS_MAX
    )
      return badPath('Неверное число точек');
    out.set('maxPoints', max);
  }
  return proxyRustRead(request, `/runtime/projects/${projectId}/archive/values?${out}`);
}
