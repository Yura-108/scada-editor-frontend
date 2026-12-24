import isEqual from 'lodash/isEqual';
import type { Component } from '@/shared/contracts/rust/Component';
import { scriptsChanged } from './rustScriptEdits';

// Слияние отдельных свойств фигур не умеет менять состав кадров и ссылки из скриптов.
export function checkFrameEdits(target: Component, before: Component, after: Component) {
  function mismatch(): never {
    throw Error('Кадры компонента изменились на сервере. Проверьте рисунок перед сохранением.');
  }
  if (target.initialFrame !== before.initialFrame) return mismatch();
  const structure = (c: Component) => c.frames.map(({ key, name }) => [key, name]);
  if (
    !isEqual(structure(before), structure(after)) &&
    (!isEqual(target.frames, before.frames) ||
      !isEqual(target.drawing, before.drawing) ||
      scriptsChanged(before, target))
  )
    return mismatch();
  if (
    after.initialFrame !== before.initialFrame &&
    after.initialFrame &&
    !target.frames.some((f) => f.key === after.initialFrame) &&
    before.frames.some((f) => f.key === after.initialFrame)
  )
    return mismatch();
}
