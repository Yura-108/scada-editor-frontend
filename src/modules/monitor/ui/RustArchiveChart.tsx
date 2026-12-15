import { useEffect, useRef, useState } from 'react';
import { buildTrendGeometry, TREND_PEN_COLORS } from '@/core/scene';
import type { ArchiveValues, ArchiveSeries } from '@/shared/contracts/rust';
import { Button } from '@/shared/ui/Button';
import { Select } from '@/shared/ui/field/Select';
import { chartSeries } from '../api/rustArchive';
import { TrendChart } from './trend/TrendChart';

function Samples({ series }: { series: ArchiveSeries }) {
  const [offset, setOffset] = useState(0);
  const points = series.initial ? [series.initial, ...series.points] : series.points;
  if (!points.length) return <p>Нет точек за выбранный период</p>;
  return (
    <>
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            <th>Время</th>
            <th>Значение</th>
            <th>Качество</th>
          </tr>
        </thead>
        <tbody>
          {points.slice(offset, offset + 10).map((point, i) => (
            <tr className="border-t" key={i}>
              <td className="py-1">
                {new Date(point.ts).toLocaleString('ru-RU', {
                  dateStyle: 'short',
                  timeStyle: 'medium',
                })}
                {point === series.initial ? ' · до начала' : ''}
              </td>
              <td className="max-w-60 break-all">{point.good ? point.value : '—'}</td>
              <td>{point.good ? 'Достоверно' : 'Нет связи'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {points.length > 10 && (
        <div className="flex items-center gap-2">
          <Button size="sm" disabled={!offset} onClick={() => setOffset(offset - 10)}>
            Назад
          </Button>
          {offset + 1}–{Math.min(points.length, offset + 10)} из {points.length}
          <Button
            size="sm"
            disabled={offset + 10 >= points.length}
            onClick={() => setOffset(offset + 10)}
          >
            Далее
          </Button>
        </div>
      )}
    </>
  );
}
export function RustArchiveChart({ data }: { data: ArchiveValues }) {
  const [selected, select] = useState(data.series[0].tag);
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 720, h: 260 });
  const series = chartSeries(data);
  const entries = [...series.values()];
  const pens = entries
    .filter((s) => s.initial?.value != null || s.points.some((p) => p.value != null))
    .map(({ tag }, i) => ({
      tag,
      name: tag,
      label: tag,
      k: 1,
      b: 0,
      color: TREND_PEN_COLORS[i % TREND_PEN_COLORS.length],
      width: 2,
    }));
  const seriesByTag = Object.fromEntries(
    entries.map((s) => [s.tag, s.initial ? [s.initial, ...s.points] : s.points]),
  );
  const from = Date.parse(data.from),
    to = Date.parse(data.to);
  const plot = { x: 65, y: 12, w: Math.max(1, size.w - 85), h: Math.max(1, size.h - 42) };
  const geometry = buildTrendGeometry({
    pens,
    seriesByTag,
    from,
    to,
    stepSec: Math.max(1, Math.ceil((to - from) / 6000)),
    plot,
  });
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [data]);
  return (
    <>
      {entries.some((s) => s.aggregated) && (
        <p className="text-sm text-warning">
          Архив проредил данные. Сократите период для большей детализации.
        </p>
      )}
      {pens.length ? (
        <>
          <div className="flex flex-wrap gap-3 text-sm">
            {pens.map((p) => (
              <span key={p.tag} className="break-all">
                <span
                  style={{ background: p.color }}
                  className="mr-2 inline-block size-3 rounded-sm"
                />
                {p.tag}
              </span>
            ))}
          </div>
          <div className="flex h-64 shrink-0">
            <TrendChart
              boxRef={boxRef}
              size={size}
              plot={plot}
              geometry={geometry}
              from={from}
              to={to}
              visiblePens={pens}
              seriesByTag={seriesByTag}
              hasPens
            />
          </div>
        </>
      ) : (
        <p>Нет числовых значений для графика</p>
      )}
      <div className="flex items-center gap-3">
        <strong>Точки</strong>
        <Select
          aria-label="Тег для таблицы"
          value={selected}
          onValueChange={select}
          options={data.series.map((s) => ({ value: s.tag, label: s.tag }))}
        />
      </div>
      <Samples
        key={selected}
        series={data.series.find((s) => s.tag === selected) ?? data.series[0]}
      />
    </>
  );
}
