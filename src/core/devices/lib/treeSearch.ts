import { NodeType } from '../types/channelsTypes';

export const treeSearch = (key: string, nodes: NodeType[]) => {
  return nodes
    .filter((node) => node.key === key || node.key.startsWith(`${key}.`))
    .map((node) => node.key);
};
