import { useCallback, useState } from 'react';
import type { SceneEntry, SceneLink } from '@/shared/contracts/rust';
import { resolveSceneLink } from '../model/rustGestures';

export function useRustNavigation(
  project: number,
  scenes: SceneEntry[] | undefined,
  select: (value: string) => void,
) {
  const storageKey = 'monitor.rust.scene.' + project;
  const [warning, warn] = useState<string>();
  const [choice, choose] = useState(() => {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const id = scenes?.find((item) => item.id === choice)?.id ?? scenes?.[0]?.id;
  const navigate = useCallback(
    (value: string) => {
      if (!value) return;
      warn(undefined);
      if (value === id) return;
      select(value);
      choose(value);
      try {
        localStorage.setItem(storageKey, value);
      } catch {
        // Память браузера недоступна.
      }
    },
    [id, select, storageKey],
  );
  const openScene = useCallback(
    (link: SceneLink) => {
      const target = resolveSceneLink(scenes ?? [], link);
      if (!target) {
        warn(
          'Не удалось однозначно определить схему «' +
            link.scene +
            '» в текущем выпуске. Проверьте имя и параметры.',
        );
        return;
      }
      navigate(target);
    },
    [navigate, scenes],
  );
  return { id, navigate, openScene, warning, warn };
}
