import { mutateEditor } from '@/server/proxy/rustEditorMutations';
import type { NextRequest } from 'next/server';

async function changeProject(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return mutateEditor(request, 'projects', Number((await params).id));
}
export { changeProject as PATCH, changeProject as DELETE };
