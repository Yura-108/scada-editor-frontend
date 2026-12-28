import { useState, type MouseEvent } from 'react';
import { choiceModal } from '@/shared/ui/dialog/confirmModal';
import { groupTargets } from '../../../lib/rustLayers';
import { runRustAction } from '../../../model/rustCanvas';
import { editRustLayer } from '../../../model/rustNodes';
import { useEditorStore } from '../../../model/editorStore';
import { canEditRustDraft } from '../../../model/rustEditAccess';
import { CanvasContextMenu } from '../CanvasContextMenu';
import type { CanvasMenuState } from '../types';

function items(hit: string | undefined, close: () => void): CanvasMenuState['items'] {
  const state = useEditorStore.getState();
  const { elements, selectedIds: ids } = state;
  const current = () => {
    const now = useEditorStore.getState();
    return (
      now.elements === elements &&
      now.scene === state.scene &&
      now.selectedIds === ids &&
      !now.pendingPlacement &&
      !now.isSaving &&
      canEditRustDraft()
    );
  };
  function command(label: string, run: () => unknown, disabled = false) {
    return {
      label,
      disabled,
      onClick: () => {
        close();
        if (current()) void run();
      },
    };
  }
  if (!hit) return [command('Вставить', () => runRustAction('paste'))];
  const selected = new Set(ids);
  const refs = elements.filter((e) => selected.has(e.key) && e.rustShape).map((e) => e.rustShape!);
  const owner = refs[0]?.component;
  const c = elements.find((e) => e.rustDrawing && e.rustDrawing.key === owner)?.rustDrawing;
  const keys = refs.map((r) => r.shape);
  const menu: CanvasMenuState['items'] = [
    command('На передний план', () => editRustLayer('front')),
    command('На задний план', () => editRustLayer('back')),
  ];
  if (c) {
    menu.push(
      command('Отразить по горизонтали', () => runRustAction('flipX', ids)),
      command('Отразить по вертикали', () => runRustAction('flipY', ids)),
    );
    const groups = groupTargets(c, keys);
    const options = groups.map((g, i) => ({
      id: String(i),
      label: g.name || 'Группа',
      description: 'Группа №' + (i + 1),
    }));
    if (c.drawing.find((s) => s.key === keys[0])?.parent)
      options.unshift({
        id: 'root',
        label: 'В корень рисунка',
        description: 'Вне групп компонента',
      });
    menu.push(
      command(
        'Переместить в группу',
        async () => {
          const answer = await choiceModal({
            title: 'Переместить в группу',
            description: 'Выберите группу в текущем компоненте.',
            options,
          });
          if (answer && current())
            editRustLayer({ group: answer === 'root' ? null : groups[Number(answer)].key });
        },
        !options.length,
      ),
      command('Копировать', () => runRustAction('copy', ids)),
    );
  }
  menu.push(
    command('Дублировать', () => runRustAction('duplicate', ids)),
    { ...command('Удалить', () => runRustAction('delete', ids)), variant: 'danger' },
  );
  return menu;
}
export function useRustMenu() {
  const [menu, setMenu] = useState<CanvasMenuState | null>(null);
  const close = () => setMenu(null);
  function open(e: MouseEvent<HTMLDivElement>, hit?: string) {
    if (!(e.target instanceof HTMLElement) || !e.target.closest('.konvajs-content')) return;
    e.preventDefault();
    e.stopPropagation();
    if (!canEditRustDraft()) return;
    const state = useEditorStore.getState();
    if (hit && !state.selectedIds.includes(hit)) state.selectMultiple([hit]);
    setMenu({ x: e.clientX, y: e.clientY, items: items(hit, close) });
  }
  return { open, menu: menu ? <CanvasContextMenu menu={menu} onClose={close} /> : null };
}
