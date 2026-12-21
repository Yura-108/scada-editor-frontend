import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/shared/ui/Badge';
import type { Issues } from '../../api/rustReleases';
import { requestSceneList } from '../../api/scenes';

function sceneLabel(scene: string, names?: Map<string, string>) {
  const name = names?.get(scene.split('?')[0]);
  return name ? `Схема «${name}» (ID ${scene})` : `Схема ${scene}`;
}

export function ReleaseReport({ items, projectId }: { items: Issues; projectId: number }) {
  const { data: names } = useQuery({
    queryKey: ['release-scene-names', projectId],
    enabled: items.some((item) => !!item.scene),
    retry: false,
    queryFn: async () => {
      const result = await requestSceneList(projectId, 'draft');
      return new Map(
        result.kind === 'list' ? result.list.map((scene) => [String(scene.id), scene.name]) : [],
      );
    },
  });
  const errors = items.filter((item) => item.severity === 'error');
  const warnings = items.filter((item) => item.severity === 'warning');
  function rows(group: Issues) {
    return (
      <ul className="space-y-2 break-words text-sm">
        {group.map((item, i) => (
          <li key={i}>
            <Badge tone={item.severity === 'error' ? 'destructive' : 'warning'}>
              {item.severity === 'error' ? 'Ошибка' : 'Предупреждение'}
            </Badge>{' '}
            {item.code === 'address_prefix_missing'
              ? 'Выберите префикс адресов в настройках проекта, сохраните настройки и повторите выпуск.'
              : item.detail}
            <div className="text-xs text-muted-foreground">
              {[
                item.code,
                item.scene && sceneLabel(item.scene, names),
                item.component && 'Компонент ' + item.component,
                item.field,
                item.path,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </li>
        ))}
      </ul>
    );
  }
  if (!errors.length) return rows(warnings);
  return (
    <div className="space-y-3">
      <p>
        Ошибок {errors.length} · Предупреждений {warnings.length}
      </p>
      {rows(errors)}
      {warnings.length > 0 && (
        <details>
          <summary className="cursor-pointer">Предупреждения ({warnings.length})</summary>
          {rows(warnings)}
        </details>
      )}
    </div>
  );
}
