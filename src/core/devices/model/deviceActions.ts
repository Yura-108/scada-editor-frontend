import { toast } from 'sonner';
import { useSessionUserStore } from '@/core/access';
import type { DeviceAction, ParamAction } from '../ui/contextMenuItems';
import type { NodeParamType } from '../types/channelsTypes';
import { OpenCreateDeviveModal } from '../ui/modals/OpenCreateDeviceModal';
import { OpenCreateProjectModal, OpenCreateSiteModal } from '../ui/modals/OpenCreateContainerModal';
import { openGatewayExportModal } from '../ui/modals/OpenGatewayExportModal';
import { confirmModal, promptModal } from '@/shared/ui/dialog/confirmModal';
import {
  createDeviceRequest,
  createParamRequest,
  deleteDeviceRequest,
  deleteImportedProjectRequest,
  deleteParamRequest,
  DeviceCascadeRequired,
  errorMessage,
  ParamValidationError,
  patchParamsRequest,
} from '../api/devicesApi';
import { useDeviceTreeStore } from './deviceTreeStore';
import { useDeviceSelection } from './deviceSelectionStore';
import { useDeviceLocksStore } from './deviceLocksStore';
import { getParamTypes, loadDeviceTemplates } from './deviceDictionaries';

/**
 * Правка базы каналов: узлы, параметры, пункты контекстного меню дерева и параметров.
 * Запрос — в `devicesApi`, результат — в дерево (`useDeviceTreeStore`).
 */
const tree = useDeviceTreeStore;

export const addDevice = async (node: { type: number; idNode: string; parentKey: string }) => {
  let created: Awaited<ReturnType<typeof createDeviceRequest>>;
  try {
    created = await createDeviceRequest(node);
  } catch (err) {
    console.error('Ошибка при создании узла:', err);
    toast.error(errorMessage(err, 'Не удалось создать узел'));
    return;
  }
  const { nodeDTO, params } = created;

  const parts = nodeDTO.key.split('.');
  const title = parts.pop() || '';
  const parentKey = parts.join('.');

  const newNode = {
    key: nodeDTO.key,
    title: title,
    parentKey: parentKey,
  };

  tree.setState((state) => ({
    nodes: [...state.nodes, newNode],
    params: [...state.params, ...params],
  }));
  if (parts.length <= 1) tree.getState().markCatalogChanged();
};

async function deleteNode(key: string) {
  try {
    await deleteDeviceRequest(key);
  } catch (error) {
    if (!(error instanceof DeviceCascadeRequired)) throw error;
    const ok = await confirmModal({
      title: 'Удалить узел вместе с потомками?',
      description: error.message,
      confirmLabel: 'Удалить поддерево',
      danger: true,
    });
    if (!ok) return false;
    await deleteDeviceRequest(key, true);
  }
  return true;
}

export const removeDevice = async (key: string) => {
  try {
    if (!(await deleteNode(key))) return;
  } catch (err) {
    console.error('Ошибка при удалении узла:', err);
    toast.error(errorMessage(err, 'Не удалось удалить узел'));
    return;
  }

  const underDeletedNode = (path: string) => path === key || path.startsWith(`${key}.`);
  tree.setState((state) => ({
    nodes: state.nodes.filter((n) => !underDeletedNode(n.key)),
    params: state.params.filter((p) => !underDeletedNode(p.parentKey)),
    loadedRootPath: state.loadedRootPath?.filter((path) => !underDeletedNode(path)) ?? null,
  }));
  const selection = useDeviceSelection.getState();
  if (selection.selectedDevice && underDeletedNode(selection.selectedDevice))
    selection.selectDevice(null);
  useDeviceLocksStore.setState((state) => ({
    editingDevices: state.editingDevices.filter((path) => !underDeletedNode(path)),
  }));
  if (key.split('.').length <= 2) tree.getState().markCatalogChanged();
  toast.success('Узел удалён');
};

/**
 * Удаление импортированного проекта целиком. Отдельно от `removeDevice`: тот чистит
 * массив по точному ключу, а у проекта тысячи потомков — они остались бы сиротами.
 */
export const removeImportedProject = async (projectKey: string) => {
  const [site, project] = projectKey.split('.');
  if (!site || !project) return;

  try {
    await deleteImportedProjectRequest(site, project);
  } catch (err) {
    console.error('Ошибка при удалении импортированного проекта:', err);
    toast.error(errorMessage(err, 'Не удалось удалить базу каналов'));
    return;
  }

  // Локально массив не правим: под проектом тысячи узлов, и фильтр по точному ключу
  // (как в removeDevice) оставил бы их в дереве без корня. Перечитываем то, что
  // осталось, и убираем проект из загруженных — иначе следующая загрузка запросила бы
  // уже несуществующий.
  const rest = (tree.getState().loadedRootPath ?? []).filter((p) => p !== projectKey);
  tree.setState({ loadedRootPath: rest });
  useDeviceSelection.getState().selectDevice(null);
  if (rest.length) {
    await tree
      .getState()
      .loadNodes(rest)
      .catch(() => {});
  } else {
    tree.setState({ nodes: [], params: [] });
  }
  tree.getState().markCatalogChanged();
  toast.success('База каналов удалена');
};

export const deleteOptionParam = async (key: string) => {
  try {
    await deleteParamRequest(key);
  } catch (err) {
    console.error('Ошибка при удалении параметра:', err);
    toast.error(errorMessage(err, 'Не удалось удалить параметр'));
    return;
  }

  tree.setState((state) => ({
    params: state.params.filter((p) => p.key !== key),
  }));
};

export const addParam = async (param: { id: number; value: string; parentKey: string }) => {
  let newParam: NodeParamType;
  try {
    newParam = await createParamRequest(param);
  } catch (err) {
    return err instanceof ParamValidationError
      ? err.fields.get('value')
      : errorMessage(err, 'Не удалось добавить параметр');
  }

  tree.setState((state) => ({
    params: [...state.params, newParam],
  }));
};

export const removeParam = async (key: string) => {
  try {
    await deleteParamRequest(key);

    tree.setState((state) => ({
      params: state.params.filter((p) => p.key !== key),
    }));
  } catch (err) {
    console.error('Ошибка при удалении параметра:', err);
    throw err; // чтобы компонент мог отреагировать
  }
};

export const updateParam = async (changes: { key: string; value: string }[]) => {
  const updated = await patchParamsRequest(changes);

  const updatedList = updated.value;

  type paramFromServer = {
    key: string;
    value: string;
  };

  // Ключи сравниваем строками: в ответе ключ — строка («235808»), а в параметрах из иерархии —
  // число. Строгое сравнение не находило параметр — значение в сторе оставалось старым (после
  // «Сохранено!» в поле возвращалось прежнее), а каждый сохранённый параметр дописывался «новым».
  const sameKey = (a: unknown, b: unknown) => String(a) === String(b);
  tree.setState((state) => {
    // Обновляем существующие
    const merged = state.params.map((param) => {
      const upd = updatedList.find((u: paramFromServer) => sameKey(u.key, param.key));
      return upd ? { ...param, value: upd.value } : param;
    });

    // Добавляем новые, которых не было
    const newParams = updatedList.filter(
      (u: paramFromServer) => !state.params.some((p) => sameKey(p.key, u.key)),
    );

    return {
      params: [...merged, ...newParams],
    };
  });
};

export const handleContextAction = async (action: DeviceAction, nodeKey: string | null) => {
  if (action === 'delete') {
    if (!nodeKey) return;
    const confirmed = await confirmModal({
      title: 'Удалить узел?',
      description: useSessionUserStore.getState().rustBackend
        ? 'Узел будет удалён из базы каналов.'
        : 'Узел и все дочерние элементы будут удалены. Действие необратимо.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (confirmed) {
      await removeDevice(nodeKey);
    }
  }
  if (action === 'add_site') {
    OpenCreateSiteModal();
  }
  if (action === 'add_project') {
    if (!nodeKey) return;
    OpenCreateProjectModal(nodeKey);
  }
  if (action === 'add') {
    await loadDeviceTemplates();
    if (!nodeKey) return;
    OpenCreateDeviveModal(nodeKey);
  }
  if (action === 'edit') {
    await useDeviceLocksStore
      .getState()
      .toggleEditing(useDeviceSelection.getState().selectedDevice ?? '');
  }
  if (action === 'export_gateway') {
    if (!nodeKey) return;
    openGatewayExportModal(nodeKey);
  }
  if (action === 'delete_import') {
    if (!nodeKey) return;
    const confirmed = await confirmModal({
      title: `Удалить базу каналов ${nodeKey} целиком?`,
      description:
        'Схемы, привязанные к тегам этой базы, потеряют связь. Отмены нет: ' +
        '«Отменить» в разделе «Изменения базы каналов» импорт и удаление не откатывает.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (confirmed) {
      await removeImportedProject(nodeKey);
    }
  }
};

export const handleContextParamAction = async (action: ParamAction, paramKey: string | null) => {
  if (action === 'delete') {
    if (paramKey) await deleteOptionParam(paramKey);
  }
  if (action === 'add') {
    if (!useDeviceSelection.getState().selectedDevice) return;
    const id = getParamTypes().find((paramsType) => paramsType.name === 'Общие параметры')?.id;
    const title = await promptModal({
      title: 'Новый параметр',
      label: 'Название параметра',
      placeholder: 'Например: Уставка давления',
      confirmLabel: 'Добавить',
    });
    if (title && id) {
      const newParam = {
        id: Number(id),
        value: title,
        parentKey: useDeviceSelection.getState().selectedDevice ?? '',
      };

      const error = await addParam(newParam);
      if (error) toast.error(error);
    }
  }
  if (action === 'edit') {
    const title = await promptModal({
      title: 'Переименовать параметр',
      label: 'Название параметра',
      confirmLabel: 'Сохранить',
    });
    if (title && paramKey) {
      const changes = [{ key: paramKey, value: title }];
      await updateParam(changes);
    }
  }
};
