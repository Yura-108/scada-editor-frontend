import { toast } from 'sonner';
import {
  pickImageFile,
  fitImageSize,
  insertRustShape,
  type ElementType,
  type SceneType,
} from '@/core/scene';
import { IMAGE_SRC_MAX_CHARS } from '@/shared/contracts/rust/constants';
import { placementFrame } from '../lib/rustNodes';
import { makeRustShape, type RustImage } from '../lib/rustPalette';
import { editorStore } from './editorStoreRef';
import { editorSession } from './editorSession';
import { canEditRustDraft } from './saveRustDraft';

export async function placeRustShape(
  scene: SceneType,
  type: ElementType,
  x: number,
  y: number,
  parent?: string,
) {
  const store = editorStore();
  const generation = editorSession.documentGeneration;
  const allowed = () =>
    store.getState().scene === scene &&
    scene.backend === 'rust' &&
    generation === editorSession.documentGeneration &&
    !store.getState().isSaving &&
    canEditRustDraft();
  if (!allowed() || !scene.rustDocument) return false;
  try {
    let image: RustImage | undefined;
    if (type === 'image') {
      const src = await pickImageFile('image/png,image/jpeg,image/gif,image/webp,image/svg+xml');
      if (!src) return false;
      if (
        src.length > IMAGE_SRC_MAX_CHARS ||
        !/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(src)
      )
        throw new Error('Выберите PNG, JPEG, GIF, WebP или SVG до 2 млн символов в base64.');
      image = { src, ...(await fitImageSize(src)) };
      if (!allowed()) return false;
    }
    const { elements } = store.getState();
    const { owner, frame } = placementFrame(elements, parent);
    const shape = makeRustShape(type, frame, x, y, image);
    const names = new Set(elements.map((el) => el.label));
    const base = shape.name;
    for (let i = 2; names.has(shape.name); i++) shape.name = base + ' ' + i;
    store.setState(insertRustShape(scene.rustDocument.root, scene.id, elements, shape, owner.key));
    return true;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Не удалось добавить фигуру');
    return false;
  }
}
