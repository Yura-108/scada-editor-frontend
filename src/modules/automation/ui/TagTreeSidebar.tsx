'use client';

import { useSessionUserStore } from '@/core/access';
import { useQueries } from '@tanstack/react-query';
import { DeviceTreePanel, TagTree, fetchDeviceTree } from '@/core/devices';
import { Banner } from '@/shared/ui/Banner';
import { Button } from '@/shared/ui/Button';
import { Spinner } from '@/shared/ui/Spinner';
import { SidePanel } from './SidePanel';

const SIZE = { min: 220, max: 640, initial: 320 };

interface Props {
  overlay: boolean;
  roots: string[];
  browseAll: boolean;
  setBrowseAll: (browseAll: boolean) => void;
  value: string | null;
  onChange: (tag: string | null) => void;
}

/** Автоматическое дерево не меняет выбор баз на странице «База каналов». */
export function TagTreeSidebar({
  overlay,
  roots,
  browseAll,
  setBrowseAll,
  value,
  onChange,
}: Props) {
  const login = useSessionUserStore((state) => state.login);
  const automatic = roots.length > 0 && !browseAll;
  const results = useQueries({
    queries: roots.map((root) => ({
      queryKey: ['automation-tag-catalog', login, root],
      queryFn: () => fetchDeviceTree([root]),
      enabled: Boolean(login),
      staleTime: 60_000,
      retry: false,
    })),
  });
  const nodes = results.flatMap((result) => result.data?.nodes ?? []);
  const unavailable = roots.filter((_, i) => results[i].isError);

  return (
    <SidePanel storageKey="automation.tagTree" title="Дерево тегов" size={SIZE} overlay={overlay}>
      <div className="flex flex-1 min-h-0 flex-col gap-2 p-3 pl-4 pt-2">
        {roots.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            className="self-start"
            onClick={() => setBrowseAll(!browseAll)}
          >
            {automatic ? 'Выбрать базы вручную' : 'Показать базы из задач'}
          </Button>
        )}
        {automatic ? (
          <>
            {unavailable.length > 0 && (
              <Banner tone="warning" title="Не удалось загрузить базы каналов">
                <p className="break-all">{unavailable.join(', ')}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    for (const result of results) if (result.isError) void result.refetch();
                  }}
                >
                  Повторить
                </Button>
              </Banner>
            )}
            {results.some((result) => result.isPending) && (
              <Spinner label="Загрузка баз каналов…" />
            )}
            {nodes.length > 0 && (
              <TagTree className="flex-1" nodes={nodes} value={value} onChange={onChange} />
            )}
          </>
        ) : (
          <DeviceTreePanel fill compact />
        )}
      </div>
    </SidePanel>
  );
}
