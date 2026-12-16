import { useEffect, useMemo, useRef, useState } from 'react';
import {
  appendTrendPoints,
  mergeTrendHistory,
  resetTrendStore,
  setTrendWatch,
} from '@/core/canvas';
import { trendTiming } from '@/core/scene';
import type { MonitorComponent, TagFrame } from '@/shared/contracts/rust';
import { archiveValues, chartSeries } from '../api/rustArchive';
import { watchTrends, livePoint } from './rustTrendFeed';

export function trendPlan(root: MonitorComponent) {
  const paths = new Set<string>();
  let seconds = 0;
  function visit(node: MonitorComponent) {
    const tags = new Map([...node.properties, ...node.internalTags].map((p) => [p.name, p.path]));
    for (const shape of node.drawing) {
      if (shape.kind !== 'trend') continue;
      const spec = shape.props.trend;
      seconds = Math.max(seconds, trendTiming(spec ? { window: spec.window } : undefined).window);
      for (const pen of spec?.pens ?? []) {
        const path = tags.get(pen.property);
        if (path) paths.add(path);
      }
    }
    node.children.forEach(visit);
  }
  visit(root);
  return { paths, ms: seconds * 1000 };
}
export function useRustTrends(
  project: number,
  root: MonitorComponent,
  values: ReadonlyMap<string, TagFrame>,
) {
  const plan = useMemo(() => trendPlan(root), [root]);
  const latest = useRef(values);
  useEffect(() => {
    latest.current = values;
  }, [values]);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!plan.paths.size) return;
    const controller = new AbortController();
    const end = Date.now();
    setTrendWatch(plan.paths, plan.ms);
    const snapshot = [...plan.paths].flatMap((path) => {
      const tag = latest.current.get(path);
      return tag ? [{ ...livePoint(tag, end), ts: end }] : [];
    });
    appendTrendPoints(snapshot);
    let frame = 0;
    const queue: ReturnType<typeof livePoint>[] = [];
    function flush() {
      frame = 0;
      appendTrendPoints(queue.splice(0));
    }
    const stop = watchTrends(project, (tags) => {
      const now = Date.now();
      for (const tag of tags) if (plan.paths.has(tag.path)) queue.push(livePoint(tag, now));
      if (queue.length >= 5000) {
        cancelAnimationFrame(frame);
        flush();
      } else if (queue.length && !frame) frame = requestAnimationFrame(flush);
    });
    void archiveValues(project, [...plan.paths], end - plan.ms, end, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        // Снимок на правой границе актуальнее последнего сброса архива.
        mergeTrendHistory(chartSeries(data), end - 1);
        if (data.series.some((s) => s.aggregated)) setMessage('История трендов прорежена.');
      })
      .catch((e) => {
        if (!controller.signal.aborted) setMessage('История трендов не загружена. ' + e.message);
      });
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      stop();
      resetTrendStore();
    };
  }, [project, plan]);
  return message;
}
