import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { grantOf, useSessionUserStore } from '@/core/access';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import type { ProjectRuntime } from '@/shared/contracts/rust/ProjectRuntime';
import { changeRuntime, publish, releaseList, runtimeInfo } from '../../api/rustReleases';
import { runtimeInfoPatch, saveBeforeProjectAction } from '../../model/projectActions';
import { withSaveLock } from '../../model/saveFlow';
import { hasUnsavedWork } from '../../model/editorStoreInternals';
import { useEditorStore } from '../../model/editorStore';

const get = useEditorStore.getState;
function checkAccess(id: number) {
  const s = get();
  const project = s.projectList.find((p) => p.id === id);
  if (
    !project ||
    !grantOf(project, useSessionUserStore.getState().admin).edit ||
    s.versionPreview ||
    s.sceneSource !== 'draft'
  )
    throw new Error('Для изменения проекта откройте черновик с правом правки.');
}

export function useRustReleases(id: number, name: string) {
  const client = useQueryClient();
  const admin = useSessionUserStore((s) => s.admin);
  const project = useEditorStore((s) => s.projectList.find((p) => p.id === id));
  const draft = useEditorStore((s) => !s.versionPreview && s.sceneSource === 'draft');
  const editable = !!project && grantOf(project, admin).edit && draft;
  const list = useQuery({
    queryKey: ['rust-releases', id],
    queryFn: () => releaseList(id),
    retry: false,
    refetchOnMount: 'always',
  });
  const key = ['rust-runtime', id];
  const state = useQuery({
    queryKey: key,
    queryFn: () => runtimeInfo(id),
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
  const adopt = (info: ProjectRuntime) => {
    client.setQueryData(key, info);
    useEditorStore.setState((s) =>
      runtimeInfoPatch(s, id, {
        inOperation: info.inOperation,
        prodVersionNo: info.prodReleaseNo ?? null,
      }),
    );
  };
  const create = useMutation({
    retry: false,
    mutationFn: async (comment: string) => {
      checkAccess(id);
      if (
        !(await saveBeforeProjectAction(get, id, {
          title: 'Сохранить схему перед выпуском?',
          description: 'В выпуск попадут только сохранённые документы проекта.',
          confirmLabel: 'Сохранить и выпустить',
        }))
      )
        return null;
      let result: Awaited<ReturnType<typeof publish>> | undefined;
      await withSaveLock(async () => {
        checkAccess(id);
        if (get().currentProject?.id === id && hasUnsavedWork())
          throw new Error('Сначала сохраните изменения схемы.');
        result = await publish(id, comment);
        return true;
      });
      return result;
    },
    onSuccess: async (result) => {
      if (result) await list.refetch();
    },
  });
  const update = useMutation({
    retry: false,
    mutationFn: async (no?: number) => {
      checkAccess(id);
      const before = state.data;
      if (!before || (!no && !before.inOperation && !before.prodReleaseNo)) return;
      const label = no
        ? 'Сделать prod'
        : before.inOperation
          ? 'Вывести из эксплуатации'
          : 'Ввести в эксплуатацию';
      const ok = await confirmModal({
        title: no ? `Сделать выпуск №${no} prod для «${name}»?` : `${label} проект «${name}»?`,
        description: no
          ? before.inOperation
            ? 'Работающий проект сразу переключится на выбранный выпуск.'
            : 'Выпуск начнёт исполняться после ввода в эксплуатацию.'
          : before.inOperation
            ? 'Исполнение проекта остановится.'
            : `Начнёт исполняться prod-выпуск №${before.prodReleaseNo}.`,
        confirmLabel: label,
        danger: !no && before.inOperation,
      });
      if (!ok) return;
      const fresh = await state.refetch({ throwOnError: true });
      if (
        fresh.data?.prodReleaseNo !== before.prodReleaseNo ||
        fresh.data?.inOperation !== before.inOperation
      )
        throw new Error('Состояние проекта изменилось. Проверьте prod и повторите действие.');
      checkAccess(id);
      try {
        adopt(
          await changeRuntime(id, no ? { releaseNo: no } : { inOperation: !before.inOperation }),
        );
      } catch (error) {
        const latest = await state.refetch();
        if (latest.isSuccess) adopt(latest.data);
        throw error;
      }
    },
  });
  return { editable, list, state, create, update };
}
