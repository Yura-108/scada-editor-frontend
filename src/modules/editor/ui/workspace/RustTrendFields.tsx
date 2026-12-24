import { TREND_DEFAULTS, TREND_LIMITS, TREND_PEN_COLORS } from '@/core/scene';
import { PENS_MAX } from '@/shared/contracts/rust/constants';
import type { TrendPen } from '@/shared/contracts/rust/TrendPen';
import type { TrendSettings } from '@/shared/contracts/rust/TrendSettings';
import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { ColorField } from '@/shared/ui/field/ColorField';
import { historyEditing } from '../../model/historyGroup';
import { Choice, Numeric, type AppearanceFields } from './RustAppearanceFields';
export function RustTrendFields({ props: p, component, change }: AppearanceFields) {
  const trend = p.trend ?? {};
  const pens = trend.pens ?? [];
  const tags = [...component.properties, ...component.internalTags].filter(
    (t) => t.valueType !== 'string',
  );
  const options = (current?: string) =>
    tags
      .filter((t) => current === t.name || !pens.some((p) => p.property === t.name))
      .map((t) => [t.name, t.name] as [string, string]);
  function patch(edit: Partial<TrendSettings>) {
    const next = { ...trend, ...edit };
    if (next.min === undefined) delete next.min;
    if (next.max === undefined) delete next.max;
    change({ trend: next });
  }
  function set(i: number, edit: Partial<TrendPen>) {
    patch({ pens: pens.map((p, j) => (j === i ? { ...p, ...edit } : p)) });
  }
  const available = options();
  return (
    <>
      <p className="text-xs text-muted-foreground">Окно, шкала и перья общие для всех кадров.</p>
      <div className="grid grid-cols-2 gap-2">
        <Numeric
          label="Окно, с"
          integer
          {...TREND_LIMITS.window}
          value={trend.window ?? TREND_DEFAULTS.window}
          change={(window) => patch({ window })}
        />
        <Numeric
          label="Шаг, с"
          integer
          {...TREND_LIMITS.step}
          value={trend.step ?? TREND_DEFAULTS.step}
          change={(step) => patch({ step })}
        />
      </div>
      <Checkbox
        label="Автошкала"
        checked={trend.min === undefined && trend.max === undefined}
        onChange={(e) =>
          patch(e.target.checked ? { min: undefined, max: undefined } : { min: 0, max: 100 })
        }
      />
      {(trend.min !== undefined || trend.max !== undefined) && (
        <div className="grid grid-cols-2 gap-2">
          <Numeric label="Минимум Y" value={trend.min ?? 0} change={(min) => patch({ min })} />
          <Numeric label="Максимум Y" value={trend.max ?? 100} change={(max) => patch({ max })} />
        </div>
      )}
      {pens.map((pen, i) => (
        <fieldset
          key={pen.property}
          className="space-y-2 rounded-md border border-border p-2 min-w-0"
        >
          <legend className="text-sm font-medium">Перо {i + 1}</legend>
          <Choice
            label="Свойство пера"
            items={options(pen.property)}
            value={pen.property}
            change={(property) => set(i, { property })}
          />
          <ColorField
            {...historyEditing}
            id={'rust-pen-' + i}
            label="Цвет пера"
            value={pen.color ?? TREND_PEN_COLORS[i % TREND_PEN_COLORS.length]}
            onChange={(color) => set(i, { color })}
          />
          <Numeric
            label="Толщина пера, px"
            value={pen.width ?? TREND_DEFAULTS.penWidth}
            {...TREND_LIMITS.width}
            change={(width) => set(i, { width })}
          />
          <div className="grid grid-cols-2 gap-2">
            <Numeric label="Коэффициент" value={pen.k ?? 1} change={(k) => set(i, { k })} />
            <Numeric label="Сдвиг" value={pen.b ?? 0} change={(b) => set(i, { b })} />
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={!i}
              onClick={() => {
                const next = [...pens];
                next.splice(i, 1);
                next.splice(i - 1, 0, pen);
                patch({ pens: next });
              }}
            >
              Выше
            </Button>
            <Button size="sm" onClick={() => patch({ pens: pens.filter((t) => t !== pen) })}>
              Удалить перо
            </Button>
          </div>
        </fieldset>
      ))}
      {available.length && pens.length < PENS_MAX ? (
        <Choice
          label="Добавить перо"
          value="+"
          items={[
            ['+', 'Выберите тег'],
            ...available.map(([name]) => [':' + name, name] as [string, string]),
          ]}
          change={(v) => {
            if (v !== '+') patch({ pens: [...pens, { property: v.slice(1) }] });
          }}
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          {!tags.length
            ? 'Добавьте числовой или логический тег в компонент.'
            : 'Нет свободных перьев или тегов.'}
        </p>
      )}
    </>
  );
}
