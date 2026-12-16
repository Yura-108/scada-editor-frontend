import { toast } from 'sonner';
import { confirmModal } from '@/shared/ui/dialog/confirmModal';
import { formatServerTime } from '@/shared/lib/serverTime';
import type { EditorState } from '../editorStore';
import {
  type VersionKind,
  type VersionListQuery,
  type VersionPreview,
  type VersionSummary,
} from '@/core/project';
// переедут в core/scene вместе с остальным lib (шаг 8)
import {
  dropScene,
  fetchCurrentVersion,
  fetchVersionAt,
  fetchVersionContent,
  fetchVersions,
  restoreVersionRequest,
} from '@/core/project';
import { editorSession } from '../editorSession';
import { editorStore } from '../editorStoreRef';
import {
  loadRustVersionHistory,
  previewRustVersion,
  previewRustVersionAt,
  restoreRustVersion,
} from '../rustVersionHistory';
import { replaceCanvasFromServer, withSaveLock } from '../saveFlow';
import {
  loadPreviousVersion,
  rememberReturnedVersion,
  reportRestoreOutcome,
} from '../versionHistory';
import {
  canWriteCurrentProject,
  enterVersionPreview,
  getErrorMessage,
  markSceneSaved,
  refuseViewOnly,
  VERSIONS_PAGE_SIZE,
} from '../editorStoreInternals';

/**
 * Зона «Версии» стора редактора: номер версии сцены, история версий, просмотр и
 * восстановление версии. Сохранение и конфликты — соседний `save.slice`.
 * Правила — в docs/domain/scene-cache-and-versions.md.
 *
 * Слайс — часть единого `useEditorStore` (docs/architecture.md, шаг 6). Его экшены читают и
 * пишут почти все зоны (сцена, проект, элементы, выделение), поэтому зависимости здесь — весь
 * `EditorState`, а не узкий срез, как у камеры и выделения.
 */
export interface VersionsSlice {
  // ── Версии документа (контракт от 11.08.2026) ─────────────────────────────────
  /** Версия сцены, на которой основаны текущие правки → уезжает в `based_on_version`.
   *  null — версий ещё нет (первое сохранение), поле не отправляем. */
  sceneVersion: number | null;
  /** Загруженный кусок истории версий (свежие первыми) для панели «История версий». */
  versions: VersionSummary[];
  isVersionsLoading: boolean;
  /** Больше строк в истории нет — «Показать ещё» прячется. */
  versionsExhausted: boolean;
  /** Курсор следующей страницы, который вернул Rust gateway. */
  rustVersionCursor: number | null;
  /**
   * Последний применённый фильтр по виду версий (то, что выбрано в панели истории).
   *
   * Обновления списка «вдогонку» (после сохранения и после восстановления) приходят
   * из стора, а не из панели, и без запомненного фильтра уходили без `kind` — то есть
   * молча подменяли отфильтрованный список полным: панель с выключенной галочкой
   * «показывать автосохранения и восстановления» начинала показывать именно их.
   */
  versionsKinds: VersionKind[] | null;
  /** Режим просмотра старой версии: холст только для чтения, правки спрятаны. */
  versionPreview: VersionPreview | null;

  refreshSceneVersion: () => Promise<void>;
  loadVersions: (opts?: VersionListQuery & { append?: boolean }) => Promise<void>;
  /** Открывает версию в режиме просмотра (не трогая несохранённые правки). */
  previewVersion: (versionNo: number) => Promise<void>;
  /** Просмотр состояния на момент времени (ISO date-time). */
  previewVersionAt: (time: string) => Promise<void>;
  exitVersionPreview: () => void;
  restoreVersion: (versionNo: number, expectedServerVersion?: number) => Promise<boolean>;
  /** «Вернуться к предыдущему сохранению»: отмена восстановления или шаг к ручному сохранению. */
  restorePreviousManualVersion: () => Promise<boolean>;
}

type EditorSet = (
  partial: Partial<EditorState> | ((state: EditorState) => Partial<EditorState>),
) => void;

const warnOutdatedRestore = () => {
  toast.warning('Схема обновилась. Откройте актуальную версию и повторите возврат.');
  return false;
};

async function restorePreviousVersion(get: () => EditorState): Promise<boolean> {
  const { scene, currentProject, sceneVersion, versionPreview } = get();
  if (!scene || versionPreview) return false;
  if (!canWriteCurrentProject()) return refuseViewOnly();
  const isCurrent = () =>
    get().scene?.id === scene.id &&
    get().currentProject?.id === currentProject?.id &&
    get().sceneVersion === sceneVersion &&
    !get().versionPreview;

  try {
    const { head, previous } = await loadPreviousVersion(Number(scene.id), VERSIONS_PAGE_SIZE);
    if (!isCurrent() || (sceneVersion != null && head?.version_no !== sceneVersion)) {
      return warnOutdatedRestore();
    }

    if (!head || !previous) {
      toast.info('Предыдущего сохранения нет');
      return false;
    }

    // Раньше кнопка срабатывала сразу, без вопроса, хотя у «Восстановить» в истории он есть,
    // и не говорила, к какой версии вернёт (#21 п. 4).
    const ok = await confirmModal({
      title: `Вернуться к версии ${previous.version_no}?`,
      description:
        `Версия ${previous.version_no} сохранена ${formatServerTime(previous.created_at)}, ${previous.user_name}. ` +
        'Будет создана новая версия с её содержимым, история не переписывается. ' +
        'Несохранённые изменения на холсте будут потеряны.',
      confirmLabel: 'Вернуться',
    });
    if (!ok) return false;

    if (!isCurrent()) return warnOutdatedRestore();
    return await get().restoreVersion(previous.version_no, head.version_no);
  } catch (err) {
    console.error(err);
    toast.error(getErrorMessage(err, 'Не удалось найти предыдущее сохранение'));
    return false;
  }
}

export const createVersionsSlice = (set: EditorSet, get: () => EditorState): VersionsSlice => ({
  sceneVersion: null,
  versions: [],
  isVersionsLoading: false,
  versionsExhausted: false,
  rustVersionCursor: null,
  versionsKinds: null,
  versionPreview: null,

  refreshSceneVersion: async () => {
    const sceneId = get().scene?.id;
    if (sceneId == null) return;

    try {
      const version = await fetchCurrentVersion('scenes', Number(sceneId));
      // Сцену могли переключить, пока запрос летел — чужую версию не подставляем.
      if (get().scene?.id !== sceneId) return;
      set({ sceneVersion: version });
    } catch (err) {
      // Молча: без версии редактор работает, а ругаться тостом на фоновый запрос,
      // которого пользователь не делал, нельзя. Первое сохранение просто уйдёт
      // без based_on_version, и бэкенд ответит 400 с внятной причиной.
      console.warn('[versions] не удалось узнать текущую версию сцены:', err);
    }
  },
  loadVersions: async (opts) => {
    if (get().scene?.backend === 'rust') return loadRustVersionHistory(opts);
    const sceneId = get().scene?.id;
    if (sceneId == null) return;

    const append = opts?.append ?? false;
    const limit = opts?.limit ?? VERSIONS_PAGE_SIZE;
    // Фильтр задаёт панель; обновления «вдогонку» (после сохранения, после
    // восстановления) приходят без него и обязаны повторить последний выбор
    // пользователя, а не молча показать все виды версий.
    const kinds = opts?.kinds ?? get().versionsKinds ?? undefined;

    set({ isVersionsLoading: true, ...(opts?.kinds ? { versionsKinds: opts.kinds } : {}) });
    try {
      const page = await fetchVersions('scenes', Number(sceneId), { ...opts, kinds, limit });
      if (get().scene?.id !== sceneId) return;

      set((state) => ({
        // Дозагрузка курсором по `to` включительна, поэтому последняя показанная
        // строка приходит повторно — отсеиваем по version_no, иначе она задваивается.
        versions: append
          ? [
              ...state.versions,
              ...page.filter((v) => !state.versions.some((x) => x.version_no === v.version_no)),
            ]
          : page,
        versionsExhausted: page.length < limit,
      }));
    } catch (err) {
      console.error(err);
      toast.error(getErrorMessage(err, 'Не удалось загрузить историю версий'));
    } finally {
      set({ isVersionsLoading: false });
    }
  },
  previewVersion: async (versionNo) => {
    if (get().scene?.backend === 'rust') return previewRustVersion(versionNo);
    const { scene } = get();
    if (!scene?.id) return;

    try {
      const doc = await fetchVersionContent('scenes', Number(scene.id), versionNo);
      const summary = get().versions.find((v) => v.version_no === versionNo);

      enterVersionPreview(doc, scene, {
        versionNo,
        kind: summary?.kind ?? 'MANUAL',
        userName: summary?.user_name ?? '',
        createdAt: summary?.created_at ?? '',
      });
    } catch (err) {
      console.error(err);
      toast.error(getErrorMessage(err, 'Не удалось открыть версию'));
    }
  },
  previewVersionAt: async (time) => {
    if (get().scene?.backend === 'rust') return previewRustVersionAt(time);
    const { scene } = get();
    if (!scene?.id) return;

    try {
      const doc = await fetchVersionAt('scenes', Number(scene.id), time);
      if (!doc) {
        toast.info('На этот момент сохранённых версий ещё не было');
        return;
      }

      // Номер версии здесь может не прийти вовсе: `at` отдаёт документ в обычной
      // форме, а не запись истории. Подставлять 0 нельзя — плашка сказала бы
      // «версия 0», а кнопка «Восстановить» восстановила бы не то.
      const versionNo = typeof doc.version_no === 'number' ? doc.version_no : null;
      const summary =
        versionNo != null ? get().versions.find((v) => v.version_no === versionNo) : undefined;

      enterVersionPreview(doc, scene, {
        versionNo,
        kind: summary?.kind ?? 'MANUAL',
        userName: summary?.user_name ?? '',
        createdAt: summary?.created_at ?? '',
        atTime: time,
      });
    } catch (err) {
      console.error(err);
      toast.error(getErrorMessage(err, 'Не удалось загрузить состояние на момент времени'));
    }
  },
  exitVersionPreview: () => {
    editorSession.rustVersionPreviewSeq += 1;
    const wasPreviewing = get().versionPreview !== null;

    if (!wasPreviewing || !editorSession.versionPreviewStash) {
      // Просмотр без стеша — состояние, которого быть не должно. Но выйти из него
      // обязаны ПОЛНОСТЬЮ: без resume() история осталась бы на паузе навсегда, и
      // редактор молча перестал бы писать шаги undo.
      editorSession.versionPreviewStash = null;
      set({ versionPreview: null });
      if (wasPreviewing) editorStore().temporal.getState().resume();
      return;
    }

    const stash = editorSession.versionPreviewStash;
    editorSession.versionPreviewStash = null;

    // Снимок «что лежит на сервере» возвращаем ДО элементов: подписчик пересчитывает isDirty
    // в момент `set`, и со снимком просмотренной версии схема выходила «изменённой» (#21 п. 3).
    editorSession.savedElementsSnapshot = stash.savedSnapshot;
    set({
      versionPreview: null,
      elements: stash.elements,
      selectedIds: stash.selectedIds,
      activeGroupKey: stash.activeGroupKey,
      selectedTableCell: null,
      currentComponentStateByElementKey: stash.currentComponentStateByElementKey,
      isDirty: stash.isDirty,
    });

    editorStore().temporal.getState().resume();
  },
  restoreVersion: async (versionNo, expectedServerVersion) => {
    if (get().scene?.backend === 'rust') return restoreRustVersion(versionNo);
    const { scene, currentProject, sceneVersion } = get();
    if (!scene?.id) return false;
    if (!canWriteCurrentProject()) return refuseViewOnly();
    const projectId = currentProject?.id;
    const isSameScene = () =>
      get().scene?.id === scene.id && get().currentProject?.id === projectId;

    // Восстановление берёт ТОТ ЖЕ замок, что и сохранение. Без этого летящее
    // сохранение (ручное или автосейв) ложится на сервер уже ПОСЛЕ восстановления и
    // откатывает его, а его ответ подменяет холст дореставрационным деревом — снаружи
    // это выглядит как «восстановление не сработало». Заодно замок сериализует два
    // восстановления подряд: побеждает нажатое последним, а не ответившее последним.
    return withSaveLock(async (): Promise<boolean> => {
      if (!isSameScene()) return false;
      if (!canWriteCurrentProject()) return refuseViewOnly();

      try {
        if (expectedServerVersion != null) {
          const latest = await fetchCurrentVersion('scenes', Number(scene.id));
          if (
            !isSameScene() ||
            get().versionPreview ||
            get().sceneVersion !== sceneVersion ||
            latest !== expectedServerVersion
          )
            return warnOutdatedRestore();
          if (!canWriteCurrentProject()) return refuseViewOnly();
        }
        // Пустой ответ на непустой сцене — признак беды (см. ниже), поэтому надо
        // знать, было ли на холсте хоть что-то ДО восстановления.
        const hadElements = get().elements.length > 0;

        const generation = editorSession.documentGeneration;
        const restored = await restoreVersionRequest('scenes', Number(scene.id), versionNo);
        if (projectId != null) dropScene(projectId, scene.id);
        if (
          expectedServerVersion != null &&
          restored.version_no != null &&
          (restored.restored_from == null || restored.restored_from === versionNo)
        ) {
          rememberReturnedVersion(Number(scene.id), restored.version_no);
        }
        if (!isSameScene() || generation !== editorSession.documentGeneration) return false;

        // Восстановление дописывает историю новой версией — просмотр закрываем без
        // возврата отложенных правок: они относятся к состоянию, которое пользователь
        // только что осознанно заменил.
        editorSession.versionPreviewStash = null;
        if (get().versionPreview) editorStore().temporal.getState().resume();
        set({ versionPreview: null });

        // Ответу доверяем холст только когда он подтверждён контрактом и не пуст:
        //  - без `version_no` бэкенд ответил не по контракту, и форму дерева в ответе
        //    никто не гарантировал;
        //  - ноль корневых компонентов при непустой сцене означает, что документ
        //    пришёл в форме, которую `rootComponentsOf` не разобрал. Применить такой
        //    ответ значит стереть схему и тут же пометить пустоту сохранённой —
        //    ближайший автосейв запишет её на сервер.
        // В обоих случаях честнее перечитать документ с сервера.
        const trustResponse =
          restored.version_no != null && (restored.components.length > 0 || !hadElements);

        await replaceCanvasFromServer(
          get,
          scene,
          projectId,
          trustResponse && restored.version_no != null
            ? { components: restored.components, version: restored.version_no }
            : null,
        );

        // Стек undo помнит элементы ДО восстановления, часть из которых на сервере
        // уже не существует — оставлять его значит дать Ctrl+Z воскресить их.
        editorStore().temporal.getState().clear();

        if (trustResponse) {
          set({
            sceneVersion: restored.version_no,
            saveConflict: null,
            staleBaseVersion: null,
            autosaveError: null,
          });
          markSceneSaved(true);
        } else {
          // loadScene уже расставил elements/снимок и сам спросил текущую версию.
          set({ saveConflict: null, staleBaseVersion: null, autosaveError: null });
        }
        void get().loadVersions();

        reportRestoreOutcome(versionNo, restored.restored_from, trustResponse);
        return true;
      } catch (err) {
        console.error(err);
        toast.error(getErrorMessage(err, 'Не удалось восстановить версию'));
        return false;
      }
    });
  },
  restorePreviousManualVersion: () =>
    get().scene?.backend === 'rust' ? Promise.resolve(false) : restorePreviousVersion(get),
});
