import { useEffect, useRef, useState } from 'react';
import {
  appendTrendPoints,
  mergeTrendHistory,
  resetTrendStore,
  setTrendClock,
  setTrendWatch,
} from '@/core/canvas';
import type { MonitorComponent, TagFrame } from '@/shared/contracts/rust';
import { archiveValues, chartSeries } from '../api/rustArchive';
import { replayFields, replayFrame, replayReader } from './rustReplay';
import { trendPlan } from './useRustTrends';
import { livePoint } from './rustTrendFeed';

export type Period = { from: number; to: number; seek: number };
type View = { cursor: number; values: Map<string, TagFrame>; empty: boolean };
export function useRustReplay(
  project: number,
  root: MonitorComponent,
  paths: string[],
  period: Period,
) {
  const [view, setView] = useState<View>();
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const rate = useRef(0);
  function play(active: boolean) {
    rate.current = active ? speed : 0;
    setPlaying(active);
  }
  function changeSpeed(value: number) {
    setSpeed(value);
    if (rate.current) rate.current = value;
  }
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const plan = trendPlan(root);
    const fields = replayFields(root);
    const tags = new Map<string, TagFrame>();
    let cursor = period.seek;
    const start = Math.min(cursor, period.to - 1);
    setTrendClock(cursor);
    setTrendWatch(plan.paths, plan.ms);
    async function history() {
      if (!plan.paths.size) return;
      try {
        const values = await archiveValues(
          project,
          [...plan.paths],
          start - plan.ms,
          start,
          signal,
        );
        if (signal.aborted) return;
        mergeTrendHistory(chartSeries(values), start);
        if (values.series.some((s) => s.aggregated))
          setNote('История трендов до курсора прорежена.');
      } catch {
        if (!signal.aborted) setNote('Историю трендов до курсора загрузить не удалось.');
      }
    }
    function pause() {
      rate.current = 0;
      setPlaying(false);
    }
    async function run() {
      const advance = replayReader(project, paths, start, period.to, signal);
      const [, initial] = await Promise.all([history(), advance(cursor)]);
      if (signal.aborted) return;
      function show(batch: typeof initial.batch, empty = false) {
        const points = [];
        for (const p of batch) {
          const tag = replayFrame(p.tag, p, fields);
          tags.set(tag.path, tag);
          if (plan.paths.has(tag.path)) points.push(livePoint(tag, cursor));
        }
        setTrendClock(cursor);
        appendTrendPoints(points);
        setView({ cursor, values: new Map(tags), empty });
      }
      show(initial.batch, initial.empty);
      let then = performance.now();
      let pending: { target: number; batch: typeof initial.batch } | undefined;
      async function tick() {
        if (signal.aborted || cursor >= period.to) return;
        const now = performance.now();
        const step = Math.floor((now - then) * rate.current);
        then = now;
        if (step > 0) {
          const target = pending?.target ?? Math.min(cursor + step, period.to);
          const delayed = setTimeout(() => {
            if (!signal.aborted) setWaiting(true);
          }, 250);
          try {
            const { batch } = pending ?? (await advance(target));
            if (signal.aborted) return;
            then = performance.now();
            if (!rate.current) pending = { target, batch };
            else {
              pending = undefined;
              cursor = target;
              show(batch);
              if (cursor === period.to) pause();
            }
          } finally {
            clearTimeout(delayed);
            if (!signal.aborted) setWaiting(false);
          }
        }
        timer = setTimeout(() => void tick().catch(fail), 200);
      }
      timer = setTimeout(() => void tick().catch(fail), 200);
    }
    function fail(reason: unknown) {
      if (signal.aborted) return;
      pause();
      controller.abort();
      setError(reason instanceof Error ? reason.message : 'Ошибка чтения архива');
    }
    void run().catch(fail);
    return () => {
      controller.abort();
      clearTimeout(timer);
      resetTrendStore();
    };
  }, [project, root, paths, period]);
  return { view, waiting, error, note, playing, play, speed, changeSpeed };
}
