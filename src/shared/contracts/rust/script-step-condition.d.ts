// Контракт SCADA v1.15.0. Сгенерировано: cargo xtask gen-contracts. Не править руками.
type ScriptValue = number | boolean | string;
type Quality = "good" | "bad";
interface Scope { $quality(path: string): Quality; readonly $device: string | null; readonly $parent: Scope; [name: string]: any; }
interface ReadonlyScope { $quality(path: string): Quality; readonly $device: string | null; readonly $parent: ReadonlyScope; readonly [name: string]: any; }
interface Project { [name: string]: any; }

/** Проект, только чтение: project.ALARM_LINE1, project['CIP.V101'].ST. */
declare const project: Readonly<Project>;

/** Таблица данных проекта: data('таблица') — все строки, data('таблица', 'ключ') — одна; только чтение. */
declare function data(table: string, key?: string): any;

/** Устройства из манифеста рецепта по псевдонимам: refs.Клапан.ST. */
declare const refs: Readonly<Record<string, ReadonlyScope>>;

/** Ход шага: сколько он идёт и подтвердил ли оператор. */
declare const $step: { readonly elapsedMs: number; readonly confirmed: boolean };
