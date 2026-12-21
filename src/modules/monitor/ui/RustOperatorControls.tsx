import { useState, useContext, useMemo, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/shared/ui/Button';
import { DialogFrame } from '@/shared/ui/dialog/DialogFrame';
import { DialogHeader, DialogBody } from '@/shared/ui/dialog/DialogParts';
import type {
  InspectorObject,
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
) {
  const operator = useContext(OperatorContext);
  const items = useMemo(() => (scene ? choices(scene.root) : []), [scene]);
  const [selection, set] = useState<{
    scene: MonitorScene;
    choice?: Choice;
    node?: MonitorComponent;
  }>();
  const show = selection?.scene === scene ? selection : undefined;
  const close = () => set(undefined);
  const gesture = useCallback(
    (node: MonitorComponent, kind: GestureKind) => {
      if (!scene) return;
      const run = node.gestures?.find((g) => g.on === kind)?.run;
      warn();
      if (run?.kind === 'openScene') return openScene(run);
      if (run?.kind === 'script') return warn('Скрипты нажатия пока не поддерживаются.');
      if (!operator) return warn('Для управления нужно право «Управление».');
      if (run?.kind === 'menu') {
        if (!items.some((item) => item.node === node && !item.gesture))
          return warn('В меню компонента нет действий.');
        set({ scene, node });
        return;
      }
      const choice = items.find((c) => c.node === node && c.gesture === kind);
      if (!choice) return warn('Действие не найдено в текущем выпуске.');
      if (!(choice.action.level >= 1 && choice.action.level <= operator.level))
        return warn('Недостаточный уровень управления для действия «' + choice.action.name + '».');
      set({ scene, choice });
    },
    [scene, items, operator, openScene, warn],
  );
  if (!scene || !operator || !items.length) return { gesture };
  const selected = show?.choice;
  const allowed = (item: Choice) => item.action.level >= 1 && item.action.level <= operator.level;
  const list = show?.node ? items.filter((c) => c.node === show.node && !c.gesture) : items;
  const dialog =
    selected && allowed(selected) ? (
      <OperatorDialog
        title={selected.action.name}
        description={scene.name + ' · ' + selected.node.name + ' · ' + selected.node.id}
        fields={selected.action.args}
        id={selected.action.id}
        fixed={selected.args}
        close={close}
      />
    ) : show ? (
      <DialogFrame size="md" onClose={close}>
        <DialogHeader title={'Действия · ' + (show.node?.name ?? scene.name)} />
        <DialogBody>
          <div className="space-y-3">
            {!list.length && <p>Нет действий в меню</p>}
            {list.map((choice, i) => (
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
    controls: (
      <>
        <Button size="sm" onClick={() => set({ scene })}>
          Действия
        </Button>
        {dialog}
      </>
    ),
  };
}
