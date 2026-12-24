// Контракт SCADA v1.31.0. Сгенерировано: cargo xtask gen-contracts. Не править руками.
type ScriptValue = number | boolean | string;
type Quality = "good" | "bad";
interface Scope { $quality(path: string): Quality; readonly $device: string | null; readonly $parent: Scope; [name: string]: any; }
interface ReadonlyScope { $quality(path: string): Quality; readonly $device: string | null; readonly $parent: ReadonlyScope; readonly [name: string]: any; }
interface Project { [name: string]: any; }

/** Проект: project.ALARM_LINE1 — внутренний тег проекта (адрес — префикс проекта и имя), project['CIP.V101'].ST — устройство по пути. */
declare const project: Project;

/** Таблица данных проекта: data('таблица') — все строки, data('таблица', 'ключ') — одна; только чтение. */
declare function data(table: string, key?: string): any;

/** Запись в журнал сервиса с ограничением частоты. */
declare const log: { info(...items: unknown[]): void; warn(...items: unknown[]): void };

/** Значения входов задачи по псевдонимам. */
declare const inputs: Readonly<Record<string, ScriptValue>>;

/** Вход задачи с качеством и возрастом; неизвестный псевдоним — ошибка. */
declare function input(alias: string): { value: ScriptValue | null; good: boolean; ageMs: number; stale: boolean };

/** Запись выхода задачи по псевдониму из объявленных. */
declare function write(alias: string, value: ScriptValue): void;

/** Память задачи между тактами; сохраняется только при успешном такте. */
declare let state: Record<string, unknown>;

/** Миллисекунды с прошлого успешного такта. */
declare const dt: number;

/** Первый успешный такт после старта. */
declare const firstRun: boolean;
