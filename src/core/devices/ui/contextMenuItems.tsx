import { Edit3, FileDown, Plus, Trash2 } from 'lucide-react';
import { ContextMenuItem } from '../types/contextMenu.type';

export type DeviceAction =
  | 'add'
  | 'add_site'
  | 'add_project'
  | 'delete'
  | 'edit'
  // Только для проектов, созданных импортом .cdbx (см. фильтр в ContextMenu).
  | 'export_gateway'
  | 'delete_import';

export const nodeMenuItems: ContextMenuItem<DeviceAction>[] = [
  {
    key: 'add_site',
    label: 'Добавить площадку',
    icon: <Plus className="w-4 h-4" />,
    action: 'add_site',
  },
  {
    key: 'add_project',
    label: 'Добавить базу каналов',
    icon: <Plus className="w-4 h-4" />,
    action: 'add_project',
  },
  {
    key: 'add',
    label: 'Добавить узел',
    icon: <Plus className="w-4 h-4" />,
    action: 'add',
    //hidden: key?.startsWith('cha'), // скрываем "Добавить" у дочерних
  },
  {
    key: 'edit',
    // Те же слова, что у кнопки панели параметров: раньше меню звало «Редактировать» /
    // «Завершить редактирование», а панель — «Начать» / «Закончить» (#16 п. 5).
    label: 'Начать редактирование',
    icon: <Edit3 className="w-4 h-4" />,
    action: 'edit',
  },
  {
    key: 'exit_edit',
    label: 'Закончить редактирование',
    icon: <Edit3 className="w-4 h-4" />,
    action: 'edit',
  },
  {
    key: 'delete',
    label: 'Удалить',
    icon: <Trash2 className="w-4 h-4" />,
    action: 'delete',
    danger: true,
  },
  {
    key: 'export_gateway',
    label: 'Выгрузить для шлюза',
    icon: <FileDown className="w-4 h-4" />,
    action: 'export_gateway',
    dividerAfter: true,
  },
  {
    key: 'delete_import',
    label: 'Удалить импортированную базу каналов',
    icon: <Trash2 className="w-4 h-4" />,
    action: 'delete_import',
    danger: true,
  },
];

export type ParamAction = 'edit' | 'add' | 'delete';

export const paramMenuItems: ContextMenuItem<ParamAction>[] = [
  {
    key: 'add',
    label: 'Добавить',
    icon: <Plus className="w-4 h-4" />,
    action: 'add',
    hidden: false,
  },
  {
    key: 'edit',
    label: 'Редактировать',
    icon: <Edit3 className="w-4 h-4" />,
    action: 'edit',
    hidden: false,
  },
  {
    key: 'delete',
    label: 'Удалить',
    icon: <Trash2 className="w-4 h-4" />,
    action: 'delete',
    danger: true,
    hidden: false,
  },
];
