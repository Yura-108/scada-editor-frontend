'use client';

import React, { useEffect, useState } from 'react';
import { History, Radio } from 'lucide-react';
import {
  ArchivePlayerBar,
  AutomationTaskPanel,
  FloatingWindowsLayer,
  MonitorActions,
  MonitorStatusBadges,
  NoReleaseNotice,
  ProcedureHud,
  ProcedurePanel,
  registerMonitorDialogs,
  RejectedNotice,
  useArchiveReplay,
  useMonitorMode,
  useMonitorWindows,
  useProcedureSync,
  useRuntimeEngine,
} from '@/modules/monitor';
import { Canvas, useEditorStore, SceneTabs } from '@/modules/editor';
import { ProjectSelect } from '@/core/project';
import { Select } from '@/shared/ui/field/Select';
import { PageFrame } from '@/shared/ui/page/PageFrame';
import { PageHeader } from '@/shared/ui/page/PageHeader';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SegmentedControl } from '@/shared/ui/SegmentedControl';
import { MONITOR_HELP } from './monitorHelp';
import { useMonitorRevoked, useMonitorSession } from './useMonitorSession';

// Окна монитора для меню элемента на холсте.
registerMonitorDialogs();

/** Вкладка выполнения процедур. Не схема — у неё нет `sceneId`, как у «Рецептов» в редакторе. */
const PROCEDURES_TAB = { key: 'procedures', label: 'Процедуры' } as const;

/**
 * Режим монитора: read-only просмотр сцены с живыми данными.
 * Сцена рендерится тем же Canvas, но с readOnly (фигуры вне hit-графа Konva);
 * движок биндингов (useRuntimeEngine) держит рантайм-сессию и применяет
 * интенты только в рантайм-карты стора — elements/undo/автосейв не затронуты
 * (автосейв здесь и не смонтирован — он живёт только в EditorClient).
 */
export default function MonitorClient() {
  const projectList = useEditorStore((s) => s.projectList);
  const currentProject = useEditorStore((s) => s.currentProject);
  const sceneList = useEditorStore((s) => s.sceneList);
  const scene = useEditorStore((s) => s.scene);
  const setCurrentProject = useEditorStore((s) => s.setCurrentProject);
  const loadScene = useEditorStore((s) => s.loadScene);
  const runtimeFlags = useEditorStore((s) => s.projectRuntimeFlags);
  const releaseVersionNo = useEditorStore((s) => s.releaseVersionNo);
  const releaseUnavailable = useEditorStore((s) => s.releaseUnavailable);
  const prodVersionNo = useEditorStore((s) =>
    currentProject ? s.projectProdVersions[currentProject.id] : undefined,
  );

  useMonitorSession();

  const projectKey = currentProject?.id ?? null;
  const { mode, setMode, isArchive } = useMonitorMode(projectKey);
  useMonitorWindows(scene?.id ?? null, projectKey, isArchive);

  const engineActive = Boolean(scene && currentProject);
  const {
    status,
    compileErrors,
    runtimeErrors,
    sessionId,
    statusDetail,
    isStale,
    subscribeTasks,
    archive,
  } = useRuntimeEngine(engineActive, mode);
  // Плеер — ровно один, здесь же: два применяли бы ленту дважды.
  const replayControls = useArchiveReplay(archive, engineActive && isArchive);

  useMonitorRevoked(status);

  // Подписка на статусы задач — пока монитор открыт. sessionId меняется при каждом переподключении
  // и смене проекта: повторная подписка безвредна, сервер просто пришлёт полный список ещё раз.
  useEffect(() => {
    if (sessionId) subscribeTasks();
  }, [sessionId, subscribeTasks]);

  const [showTasks, setShowTasks] = useState(false);

  // Вкладка «Процедуры» — ровно тот же приём, что у «Рецептов» в редакторе:
  // SceneTabs умеет вкладку-не-схему через `extraTab`, менять его не пришлось.
  const [showProcedures, setShowProcedures] = useState(false);

  // Опрос состояния процедуры, подсказка восстановления и тосты об отказах — РОВНО ЗДЕСЬ.
  // Их два потребителя (панель и HUD), и повтори каждый эти эффекты у себя, вышло бы
  // два опроса и по два тоста на событие.
  useProcedureSync();

  const isLive = !isArchive && status === 'live';

  return (
    <PageFrame>
      <PageHeader
        title="Монитор"
        help={MONITOR_HELP[showProcedures ? 'procedures' : mode]}
        helpSectionId={`monitor-${showProcedures ? 'procedures' : mode}`}
        className="gap-2 xl:gap-3"
        shrinkContent
        actions={
          <MonitorStatusBadges
            hasScene={Boolean(scene)}
            isArchive={isArchive}
            status={status}
            statusDetail={statusDetail}
            isStale={isStale}
            compileErrors={compileErrors}
            runtimeErrors={runtimeErrors}
            releaseVersionNo={releaseVersionNo}
          />
        }
      >
        <ProjectSelect
          className="min-w-24 max-w-32 lg:min-w-40 lg:max-w-48"
          projects={projectList}
          value={currentProject?.id}
          onChange={(id) => setCurrentProject(projectList.find((p) => p.id === id) ?? null)}
          // Помечаем только выключенные: это объясняет, почему у проекта не будет данных.
          // Пометка у рабочих была бы шумом — их большинство.
          labelOf={(p) => `${p.name}${runtimeFlags[p.id] === false ? ' — не в эксплуатации' : ''}`}
        />

        <Select
          size="sm"
          aria-label="Схема"
          className="min-w-24 max-w-32 xl:max-w-48"
          // На экране процедур схема не показана — и в списке её нет (#6 п. 3): выбор любой,
          // в том числе той же, возвращает к схеме.
          value={showProcedures || scene?.id == null ? '' : String(scene.id)}
          disabled={!currentProject}
          onValueChange={(v) => {
            const id = Number(v);
            if (!Number.isSafeInteger(id)) return;
            setShowProcedures(false);
            if (id !== scene?.id) void loadScene(id);
          }}
          placeholder="Схема…"
          options={sceneList.map((s) => ({ value: String(s.id), label: s.name }))}
        />

        <SegmentedControl
          className="ml-auto"
          aria-label="Режим монитора"
          value={mode}
          onValueChange={(m) => {
            setMode(m);
            // Процедуры — живое управление, в архиве им не место.
            if (m === 'archive') {
              setShowProcedures(false);
              setShowTasks(false);
            }
          }}
          items={[
            { value: 'live', label: 'Живые данные', icon: Radio, tone: 'success' },
            { value: 'archive', label: 'Архив', icon: History, tone: 'warning', disabled: !scene },
          ]}
        />

        <MonitorActions
          live={isLive && Boolean(sessionId)}
          showTasks={showTasks}
          onToggleTasks={() => setShowTasks((v) => !v)}
        />
      </PageHeader>

      {isArchive && scene && <ArchivePlayerBar controls={replayControls} />}

      {/* Панель быстрого доступа — тот же компонент, что и в редакторе. Вкладки ведут
          только на закреплённые схемы, поэтому список «Схема…» выше остаётся: он
          единственный способ открыть любую другую. Ни схемы, ни закреплённых — полоса
          не рисуется вовсе (SceneTabs вернёт null). */}
      <SceneTabs
        activeKey={showProcedures ? PROCEDURES_TAB.key : scene ? `scene:${scene.id}` : ''}
        onActivate={(key) => {
          if (key === PROCEDURES_TAB.key) {
            setShowProcedures(true);
            return;
          }
          setShowProcedures(false);
          const id = Number(key.slice('scene:'.length));
          // Без openSceneGuarded: монитор не редактирует, спрашивать про
          // несохранённые правки не о чем, палитра ему не нужна.
          if (Number.isSafeInteger(id) && id !== scene?.id) void loadScene(id);
        }}
        extraTab={isArchive ? undefined : PROCEDURES_TAB}
        contentId="monitor-canvas"
        ariaLabel="Закреплённые схемы"
        // Закрепления — общая настройка проекта, их меняет инженер в редакторе.
        editable={false}
      />

      {/* Холст: read-only, пан/зум доступны */}
      {/* `relative` — точка отсчёта для HUD процедуры: он absolute внутри этого блока.
          Не `fixed`, как у баннеров редактора: там опорой служат --ws-*-m, которых
          в мониторе нет, и пришлось бы вручную вычитать тулбар и полосу вкладок. */}
      {/* «Фоновые задачи» — колонкой справа: висела поверх схемы и кнопок «Запустить» /
          «Повторить» без затемнения, и под ней было не видно содержимого (#6 п. 8). */}
      <div className="flex flex-1 min-h-0">
        <div
          id="monitor-canvas"
          className="relative flex-1 min-w-0 min-h-0 overflow-hidden bg-card"
        >
          {releaseUnavailable && !scene ? (
            <NoReleaseNotice
              prodVersionNo={prodVersionNo}
              inOperation={projectKey == null ? undefined : runtimeFlags[projectKey]}
            />
          ) : showProcedures ? (
            <ProcedurePanel />
          ) : !isArchive && status === 'rejected' ? (
            <RejectedNotice detail={statusDetail} />
          ) : scene ? (
            <Canvas readOnly archive={isArchive} />
          ) : (
            <EmptyState
              size="sm"
              title={currentProject ? 'Выберите схему' : 'Выберите проект и схему'}
              className="h-full justify-center"
            />
          )}

          {/* Над вкладкой «Процедуры» HUD не нужен — он дублировал бы её и закрывал. */}
          {scene && !showProcedures && !isArchive && status !== 'rejected' && <ProcedureHud />}
          {/* «Опции» и инспектор — плавающие окна над схемой, не модалки. */}
          {!showProcedures && !isArchive && <FloatingWindowsLayer />}
        </div>
        {showTasks && <AutomationTaskPanel onClose={() => setShowTasks(false)} />}
      </div>
    </PageFrame>
  );
}
