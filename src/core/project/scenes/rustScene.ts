import type { CachedScene } from './sceneCache';
import { renderRustScene, type DiagramElement, type SceneType } from '@/core/scene';
import { MODEL_FORMAT_VERSION } from '@/shared/contracts/rust/constants';
import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';
import type { TemplateDocument } from '@/shared/contracts/rust/TemplateDocument';
import type { TemplateRef } from '@/shared/contracts/rust/TemplateRef';
import type { VersionContent } from '@/shared/contracts/rust/VersionContent';

function versionedDocument<T extends SceneDocument | TemplateDocument>(
  data: unknown,
): VersionContent<T> {
  const { version, document } = (data ?? {}) as Partial<VersionContent<T>>;
  if (
    !version ||
    !Number.isSafeInteger(version.versionNo) ||
    version.versionNo < 1 ||
    !document ||
    document.v !== MODEL_FORMAT_VERSION ||
    typeof document.name !== 'string' ||
    !document.root ||
    typeof document.root.key !== 'string'
  ) {
    throw new Error('Некорректный документ Rust или номер его версии');
  }
  return { version, document };
}

export async function loadTemplate({ id, version }: TemplateRef): Promise<TemplateDocument> {
  if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(version) || version < 1) {
    throw new Error('В документе Rust указана неверная версия шаблона');
  }
  const response = await fetch(`/api/editor/rust/templates/${id}/versions/${version}`);
  if (!response.ok)
    throw new Error(`Не удалось загрузить шаблон ${id} версии ${version} (${response.status})`);
  const result = versionedDocument<TemplateDocument>(await response.json());
  if (result.version.versionNo !== version) throw new Error('Шлюз вернул другую версию шаблона');
  return result.document;
}

export async function readRustScene(
  data: unknown,
  projectId: number,
  sceneId: number,
): Promise<CachedScene & { elements: DiagramElement[]; version: number; scene: SceneType }> {
  const { document, version } = versionedDocument<SceneDocument>(data);
  const canvas = document.canvas;
  if (
    !canvas ||
    !Number.isFinite(canvas.w) ||
    !Number.isFinite(canvas.h) ||
    canvas.w <= 0 ||
    canvas.h <= 0
  ) {
    throw new Error('Некорректный размер листа в документе Rust');
  }
  const elements = await renderRustScene(document, sceneId, loadTemplate);
  return {
    scene: {
      id: sceneId,
      project_id: projectId,
      name: document.name,
      version: version.versionNo,
      backend: 'rust',
      rustDocument: document,
      rustVersionKind: version.kind,
      type: 'scene',
      parent_key: null,
      image: null,
      children: [],
    },
    version: version.versionNo,
    elements,
  };
}
