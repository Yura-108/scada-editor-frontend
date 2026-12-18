import type { ComponentTemplateList } from '@/shared/contracts/rust/ComponentTemplateList';
export async function rustComponentList({ signal }: { signal: AbortSignal }) {
  const response = await fetch('/api/editor/rust/templates', { signal });
  if (!response.ok) throw new Error('Не удалось загрузить шаблоны');
  const list: ComponentTemplateList = await response.json();
  if (!Array.isArray(list.items)) throw new Error('Некорректный список шаблонов');
  return list;
}
