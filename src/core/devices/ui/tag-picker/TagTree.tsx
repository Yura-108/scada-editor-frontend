'use client';

import React, { useMemo, useState } from 'react';
import Tree from 'rc-tree';
import type { Key } from 'rc-tree/es/interface';
import { Activity, Box, Building2, Cpu, FolderOpen } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import SwitcherIcon from '@/shared/ui/SwitcherIcon';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SearchInput } from '@/shared/ui/field/SearchInput';
import {
  allTreeKeys,
  buildDeviceTreeData,
  leafKeysOf,
  searchExpandKeys,
  type DeviceTreeNodeInfo,
} from '../../lib/deviceTreeData';
import type { NodeType } from '../../types/channelsTypes';
import { useDeviceTreeStore } from '../../model/deviceTreeStore';
import ChannelsProjectPicker from '../ChannelsProjectPicker';
import { useTagTreeCheck } from './useTagTreeCheck';

const NO_KEYS: Key[] = [];

/** Иконка узла по глубине пути: площадка, проект, устройство, канал. */
function NodeIcon({ depth, isLeaf }: { depth: number; isLeaf: boolean }) {
  const className = 'h-4 w-4 shrink-0';
  if (depth === 1) return <Building2 className={cn(className, 'text-primary')} />;
  if (depth === 2) return <FolderOpen className={cn(className, 'text-warning')} />;
  if (depth === 3) return <Cpu className={cn(className, 'text-info')} />;
  return isLeaf ? (
    <Activity className={cn(className, 'text-tag')} />
  ) : (
    <Box className={cn(className, 'text-muted-foreground')} />
  );
}

type TagTreeProps = { className?: string; nodes?: NodeType[] } & (
  | { multiple?: false; value: string | null; onChange: (tag: string | null) => void }
  /**
   * Несколько тегов: отметка устройства отмечает всё поддерево, наружу уходят только каналы.
   * Отметки — снаружи (`value`), чтобы окно могло снять тег из своего списка выбранных.
   */
  | { multiple: true; value: string[]; onChange: (tags: string[]) => void }
);

/**
 * Дерево тегов для выбора: поиск по пути и выбор канала (конечного узла — у устройства
 * значения нет). Выделение своё: общее выделение страницы «База каналов»
 * (`selectedDevice`) не трогается. Дерево пусто — здесь же выбор площадки и проекта.
 */
export function TagTree(props: TagTreeProps) {
  const nodes = useDeviceTreeStore((s) => props.nodes ?? s.nodes);
  const [query, setQuery] = useState('');
  // Раскрытие — своё, а не внутреннее `rc-tree`: иначе поиск оставлял найденное в свёрнутых
  // ветках (#11 п. 3). Путь к совпадениям добавляется к раскрытому руками, а не заменяет его.
  const [expandedKeys, setExpandedKeys] = useState<Key[]>([]);
  const search = (text: string) => {
    setQuery(text);
    const reveal = searchExpandKeys(nodes, text);
    if (reveal.length) setExpandedKeys((prev) => [...new Set([...prev, ...reveal])]);
  };

  // Дерево тысячное: фильтруем плоский список ДО сборки дерева — промежуточные узлы
  // достроятся из путей выживших листьев.
  const visibleNodes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return nodes;
    return nodes.filter((n) => n.key.toLowerCase().includes(needle));
  }, [nodes, query]);

  const treeData = useMemo(
    () =>
      buildDeviceTreeData(visibleNodes, (info: DeviceTreeNodeInfo) => (
        <span className="inline-flex items-center gap-2 py-0.5" title={info.key}>
          <NodeIcon depth={info.key.split('.').length} isLeaf={info.isLeaf} />
          <span className="text-sm">{info.title}</span>
        </span>
      )),
    [visibleNodes],
  );

  const leafKeys = useMemo(() => leafKeysOf(nodes), [nodes]);
  const visibleKeys = useMemo(() => allTreeKeys(visibleNodes), [visibleNodes]);
  const { check, clickRow } = useTagTreeCheck({
    value: props.multiple ? props.value : [],
    onChange: (tags) => {
      if (props.multiple) props.onChange(tags);
    },
    leafKeys,
    visibleKeys,
    expandedKeys,
    setExpandedKeys,
  });

  if (nodes.length === 0 && !props.nodes) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center',
          props.className,
        )}
      >
        <p className="text-sm text-muted-foreground">
          Выберите площадку и базу каналов, чтобы загрузить дерево устройств.
        </p>
        <ChannelsProjectPicker layout="stacked" />
      </div>
    );
  }

  return (
    <div className={cn('flex min-h-0 flex-col gap-3', props.className)}>
      <SearchInput
        size="sm"
        className="shrink-0"
        value={query}
        onChange={(e) => search(e.target.value)}
        aria-label="Поиск по пути тега"
        placeholder="Поиск по пути тега"
      />
      <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar rounded-lg border bg-background px-2 py-3">
        {treeData.length === 0 ? (
          <EmptyState size="sm" title="Ничего не найдено" className="py-10" />
        ) : props.multiple ? (
          <Tree
            treeData={treeData}
            checkable
            // Строка «выбирается», но выделения нет: клик по названию раскрывает ветку или
            // отмечает канал (useTagTreeCheck). С `selectable={false}` rc-tree превращал клик
            // по строке в клик по галочке — и отмечал всё поддерево (#24 п. 1).
            selectable
            selectedKeys={NO_KEYS}
            onSelect={(_, { node }) => clickRow(String(node.key))}
            showLine={false}
            showIcon={false}
            switcherIcon={SwitcherIcon}
            expandedKeys={expandedKeys}
            onExpand={setExpandedKeys}
            autoExpandParent={false}
            checkedKeys={props.value}
            onCheck={(keys) => void check(Array.isArray(keys) ? keys : keys.checked)}
            className="custom-tree tag-tree-checkable"
          />
        ) : (
          <Tree
            treeData={treeData}
            showLine={false}
            showIcon={false}
            switcherIcon={SwitcherIcon}
            expandedKeys={expandedKeys}
            onExpand={setExpandedKeys}
            autoExpandParent={false}
            selectedKeys={props.value ? [props.value] : []}
            // Ветку выбрать нельзя: значение есть только у конечного узла.
            onSelect={(keys: Key[]) => {
              const key = keys[0] as string | undefined;
              if (key && leafKeys.has(key)) props.onChange(key);
            }}
            className="custom-tree"
          />
        )}
      </div>
    </div>
  );
}
