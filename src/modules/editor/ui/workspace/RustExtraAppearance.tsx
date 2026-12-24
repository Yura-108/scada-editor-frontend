import type { ShapeKind } from '@/shared/contracts/rust/ShapeKind';
import type { ShapeProps } from '@/shared/contracts/rust/ShapeProps';
import { Checkbox } from '@/shared/ui/field/Checkbox';
import { Caption, Choice, Numeric, type AppearanceFields } from './RustAppearanceFields';
import { RustTableFields } from './RustTableFields';
import { RustTrendFields } from './RustTrendFields';

export function RustExtraAppearance(fields: AppearanceFields & { kind: ShapeKind }) {
  const { kind, props: p, change } = fields;
  const flag = (key: keyof ShapeProps, label: string, fallback = false) => (
    <Checkbox
      label={label}
      checked={Boolean(p[key] ?? fallback)}
      onChange={(e) => change({ [key]: e.target.checked })}
    />
  );
  const numeric = (
    key: keyof ShapeProps,
    label: string,
    fallback: number,
    min?: number,
    max?: number,
    integer = false,
  ) => (
    <Numeric
      label={label}
      value={Number(p[key] ?? fallback)}
      min={min}
      max={max}
      integer={integer}
      change={(v) => change({ [key]: v })}
    />
  );
  const dash = p.strokeDasharray || 'solid';
  const patterns: [string, string][] = [
    ['solid', 'Сплошная'],
    ['6 4', 'Пунктир'],
    ['2 4', 'Точки'],
    ['10 4 2 4', 'Штрихпунктир'],
  ];
  if (!patterns.some(([k]) => k === dash)) patterns.push([dash, dash]);
  return (
    <>
      {kind === 'polygon' && numeric('sides', 'Количество углов', 3, 3, 1000, true)}
      {['circle', 'arc'].includes(kind) &&
        numeric('radius', 'Радиус, px', (p.w || 80) / 2, kind === 'arc' ? 20 : 1)}
      {kind === 'arc' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {numeric('rotate', 'Начало, °', 0, -360, 360)}
            {numeric('angle', 'Раствор, °', 90, 1, 360)}
          </div>
          {numeric('innerRadius', 'Внутренний радиус, px', 0, 0, p.radius ?? (p.w || 80) / 2)}
        </>
      )}
      {kind === 'path' && <Caption label="Контур SVG" value={p.d} change={(d) => change({ d })} />}
      {['line', 'curve'].includes(kind) && (
        <>
          {flag('arrowStart', 'Стрелка в начале')}
          {flag('arrowEnd', 'Стрелка в конце')}
        </>
      )}
      {['rectangle', 'circle', 'line', 'curve', 'arc', 'polygon', 'path'].includes(kind) && (
        <Choice
          label="Стиль контура"
          items={patterns}
          value={dash}
          change={(v) => change({ strokeDasharray: v === 'solid' ? '' : v })}
        />
      )}
      {['slider', 'gauge', 'progressBar'].includes(kind) && (
        <>
          {!p.source && numeric('value', 'Значение', 0)}
          {kind !== 'progressBar' && (
            <div className="grid grid-cols-2 gap-2">
              {numeric('min', 'Минимум', 0)}
              {numeric('max', 'Максимум', 100)}
            </div>
          )}
        </>
      )}
      {kind === 'gauge' && (
        <>
          <Caption label="Единица измерения" value={p.unit} change={(unit) => change({ unit })} />
          {numeric('precision', 'Знаков после запятой', 0, 0, 10, true)}
          {flag('showValue', 'Показывать значение', true)}
          <div className="grid grid-cols-2 gap-2">
            {numeric('arcStart', 'Начало шкалы, °', -220, -360, 360)}
            {numeric('arcEnd', 'Конец шкалы, °', 40, -360, 360)}
          </div>
        </>
      )}
      {kind === 'input' && (
        <Caption
          label="Подсказка"
          value={p.placeholder}
          change={(placeholder) => change({ placeholder })}
        />
      )}
      {['input', 'dropdown'].includes(kind) && !p.source && (
        <Caption
          label="Значение"
          value={String(p.value ?? '')}
          change={(value) => change({ value })}
        />
      )}
      {['checkbox', 'toggle', 'button'].includes(kind) && !p.source && (
        <Checkbox
          label={kind === 'button' ? 'Нажата' : 'Включено'}
          checked={Boolean(p.value ?? (kind === 'button' ? p.pressed : p.checked))}
          onChange={(e) =>
            change({
              value: e.target.checked,
              [kind === 'button' ? 'pressed' : 'checked']: e.target.checked,
            })
          }
        />
      )}
      {kind === 'button' && flag('enabled', 'Доступна', true)}
      {kind === 'image' && (
        <Choice
          label="Масштаб изображения"
          value={p.objectFit ?? 'contain'}
          items={[
            ['contain', 'Вписать'],
            ['cover', 'Заполнить'],
            ['fill', 'Растянуть'],
          ]}
          change={(v) => change({ objectFit: v as ShapeProps['objectFit'] })}
        />
      )}
      {kind === 'progressBar' && (
        <>
          <Caption label="Заголовок" value={p.text} change={(text) => change({ text })} />
          {flag('showPercentage', 'Показывать проценты', true)}
        </>
      )}
      {['progressBar', 'chart'].includes(kind) && (
        <Choice
          label="Ориентация"
          items={[
            ['horizontal', 'Горизонтальная'],
            ['vertical', 'Вертикальная'],
          ]}
          value={p.orientation ?? (kind === 'chart' ? 'vertical' : 'horizontal')}
          change={(v) => change({ orientation: v as ShapeProps['orientation'] })}
        />
      )}
      {['trend', 'chart'].includes(kind) && (
        <>
          <Caption label="Заголовок" value={p.title} change={(title) => change({ title })} />
          {flag('showGrid', 'Показывать сетку', true)}
        </>
      )}
      {kind === 'chart' && (
        <>
          <Choice
            label="Вид графика"
            value={p.chartType ?? 'bar'}
            items={[
              ['bar', 'Столбцы'],
              ['line', 'Линия'],
              ['area', 'Область'],
            ]}
            change={(v) => change({ chartType: v as ShapeProps['chartType'] })}
          />
          {flag('showValues', 'Показывать значения', true)}
        </>
      )}
      {kind === 'table' && <RustTableFields {...fields} />}
      {kind === 'trend' && (
        <>
          {flag('showLegend', 'Показывать легенду', true)}
          {flag('showDots', 'Показывать точки')}
          <RustTrendFields {...fields} />
        </>
      )}
    </>
  );
}
