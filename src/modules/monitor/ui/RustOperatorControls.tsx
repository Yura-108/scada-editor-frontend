import { sceneWrites } from '../model/rustComponentMenu';
import { clickResult, type MenuChoice } from '../model/rustClick';
import type { ClickPoint } from '../model/rustGestures';
import type { monitorBindings } from '../model/rustBindings';
import { RustClickMenu } from './RustClickMenu';
import { useRef, useState, useContext, useMemo, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/shared/ui/Button';
import { DialogFrame } from '@/shared/ui/dialog/DialogFrame';
import { DialogHeader, DialogBody } from '@/shared/ui/dialog/DialogParts';
import type {
  InspectorObject,
  ArgDecl,
  MonitorComponent,
  MonitorScene,
  GestureKind,
  SceneLink,
} from '@/shared/contracts/rust';
import { OperatorContext, OperatorDialog } from './OperatorDialog';
import { choices, findNode, writable, type Choice } from '../model/rustOperator';
import { monitorScene } from '../api/rustMonitor';

export function ObjectOptions({ object }: { object: InspectorObject }) {
  const operator = useContext(OperatorContext);
  const [open, setOpen] = useState(false);
  const project = operator?.project,
    release = operator?.release;
  const scene = useQuery({
    queryKey: ['rust-options', project, release, object.scene],
    enabled: open && !!operator,
    gcTime: 0,
    queryFn: ({ signal }) => monitorScene(project!, release!, object.scene, signal),
  });
  if (!operator) return null;
  const close = () => setOpen(false);
  if (!open)
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        Опции
      </Button>
    );
  const node = scene.data && findNode(scene.data.root, object.id);
  const fields = node ? writable(node, object, operator.level) : [];
  if (!fields.length)
    return (
      <DialogFrame size="md" onClose={close}>
        <DialogHeader title={'Опции · ' + object.name} />
        <DialogBody>
          {scene.isPending
            ? 'Загрузка схемы…'
            : (scene.error?.message ??
              (!node
                ? 'Компонент не найден в выпуске'
                : 'Нет доступных для записи тегов на вашем уровне.'))}
        </DialogBody>
      </DialogFrame>
    );
  return (
    <OperatorDialog
      title={'Запись · ' + object.name}
      description={object.sceneName + ' · ' + object.id}
      fields={fields}
      close={close}
      id={null}
    />
  );
}

export function useSceneActions(
  scene: MonitorScene | undefined,
  openScene: (link: SceneLink) => void,
  warn: (message?: string) => void,
  click: ReturnType<typeof monitorBindings>['click'],
) {
  const operator = useContext(OperatorContext);
  const items = useMemo(() => (scene ? choices(scene.root) : []), [scene]);
  const writes = useMemo(
    () =>
      scene && operator
        ? sceneWrites(scene.root, operator.level)
        : new Map<MonitorComponent, ArgDecl[]>(),
    [scene, operator],
  );
  const serial = useRef(0);
  const [selection, set] = useState<{
    scene: MonitorScene;
    choice?: Choice;
    menu?: { node: MonitorComponent; options?: boolean; point: ClickPoint; items: MenuChoice[] };
    write?: MonitorComponent;
  }>();
  const show = selection?.scene === scene ? selection : undefined;
  const close = () => set(undefined);
  const contextMenu = useCallback(
    (node: MonitorComponent, point: ClickPoint) => {
      if (!scene || !operator) return;
      serial.current++;
      const entries = items
        .filter((c) => c.node === node && !c.gesture)
        .map((choice) => ({ label: choice.action.name, choice }));
      const options = writes.has(node);
      if (!entries.length && !options)
        return warn('У компонента «' + node.name + '» нет доступных пунктов меню.');
      warn();
      set({ scene, menu: { node, point, items: entries, options } });
    },
    [scene, operator, items, writes, warn],
  );
  const gesture = useCallback(
    (node: MonitorComponent, kind: GestureKind, point: ClickPoint) => {
      const token = ++serial.current;
      if (!scene) return;
      const run = node.gestures?.find((g) => g.on === kind)?.run;
      warn();
      if (run?.kind === 'openScene') return openScene(run);
      if (run?.kind === 'script') {
        click(node, run.code, (data, error) => {
          if (token !== serial.current) return;
          if (error) return warn(error);
          try {
            const result = clickResult(node, data);
            if (!result) return;
            if (result.kind === 'scene') return openScene(result.link);
            if (!operator) return warn('Для управления нужно право «Управление».');
            if (result.kind === 'menu')
              return set({ scene, menu: { node, point, items: result.items } });
            const { choice } = result;
            if (!(choice.action.level >= 1 && choice.action.level <= operator.level))
              return warn(
                'Недостаточный уровень управления для действия «' + choice.action.name + '».',
              );
            set({ scene, choice });
          } catch (e) {
            warn((e as Error).message);
          }
        });
        return;
      }
      if (!operator) return warn('Для управления нужно право «Управление».');
      if (run?.kind === 'menu') return contextMenu(node, point);
      const choice = items.find((c) => c.node === node && c.gesture === kind);
      if (!choice) return warn('Действие не найдено в текущем выпуске.');
      if (!(choice.action.level >= 1 && choice.action.level <= operator.level))
        return warn('Недостаточный уровень управления для действия «' + choice.action.name + '».');
      set({ scene, choice });
    },
    [scene, items, operator, openScene, warn, click, contextMenu],
  );
  if (!scene || !operator) return { gesture };
  const selected = show?.choice;
  const allowed = (item: Choice) => item.action.level >= 1 && item.action.level <= operator.level;
  const menu = show?.menu;
  const dialog =
    show?.write && writes.has(show.write) ? (
      <OperatorDialog
        title={'Запись · ' + show.write.name}
        description={scene.name + ' · ' + show.write.id}
        fields={writes.get(show.write)!}
        id={null}
        close={close}
      />
    ) : selected && allowed(selected) ? (
      <OperatorDialog
        title={selected.action.name}
        description={scene.name + ' · ' + selected.node.name + ' · ' + selected.node.id}
        fields={selected.action.args}
        id={selected.action.id}
        fixed={selected.args}
        close={close}
      />
    ) : menu ? (
      <RustClickMenu
        {...menu}
        options={menu.options ? () => set({ scene, write: menu.node }) : undefined}
        allowed={allowed}
        select={(choice) => set({ scene, choice })}
        close={close}
      />
    ) : show ? (
      <DialogFrame size="md" onClose={close}>
        <DialogHeader title={'Действия · ' + scene.name} />
        <DialogBody>
          <div className="space-y-3">
            {Array.from(writes.keys(), (node) => (
              <div key={node.id} className="flex items-center justify-between gap-2 border-b pb-2">
                <span className="text-sm break-all">
                  {node.name} · {node.id}
                </span>
                <Button onClick={() => set({ scene, write: node })}>Опции</Button>
              </div>
            ))}
            {items.map((choice, i) => (
              <div
                key={i}
                className="flex flex-wrap items-center justify-between gap-2 border-b pb-2"
              >
                <div className="text-sm break-all">
                  {choice.node.name} · {choice.node.id}
                  <p className="text-xs text-muted-foreground">
                    {choice.gesture === 'click'
                      ? 'Нажатие'
                      : choice.gesture
                        ? 'Двойное нажатие'
                        : 'Меню'}{' '}
                    · Требуется уровень {choice.action.level}
                  </p>
                </div>
                <Button disabled={!allowed(choice)} onClick={() => set({ scene, choice })}>
                  {choice.action.name}
                </Button>
              </div>
            ))}
          </div>
        </DialogBody>
      </DialogFrame>
    ) : null;
  return {
    gesture,
    contextMenu,
    controls: (
      <>
        {(items.length > 0 || writes.size > 0) && (
          <Button
            size="sm"
            onClick={() => {
              serial.current++;
              set({ scene });
            }}
          >
            Действия
          </Button>
        )}
        {dialog}
      </>
    ),
  };
}
