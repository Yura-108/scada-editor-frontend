// Контракт SCADA v1.28.0. Сгенерировано: cargo xtask gen-contracts. Не править руками.
type ScriptValue = number | boolean | string;
type Quality = "good" | "bad";
interface Scope { $quality(path: string): Quality; readonly $device: string | null; readonly $parent: Scope; [name: string]: any; }
interface ReadonlyScope { $quality(path: string): Quality; readonly $device: string | null; readonly $parent: ReadonlyScope; readonly [name: string]: any; }
interface Project { [name: string]: any; }

/** Свой компонент: self.ST — тег, self.Режим — внутренний тег, self.V11.ST, self.$parent.V12.ST, self.мойка.V101.ST. Присвоение тегу ПЛК — команда, внутреннему тегу — сразу. */
declare const self: Scope;

/** Проект: project.ALARM_LINE1 — внутренний тег проекта (адрес — префикс проекта и имя), project['CIP.V101'].ST — устройство по пути. */
declare const project: Project;

/** Аргументы действия по объявлению: постоянные из жеста, из скрипта клика или из формы. */
declare const args: Readonly<Record<string, ScriptValue>>;

/** Таблица данных проекта: data('таблица') — все строки, data('таблица', 'ключ') — одна; только чтение. */
declare function data(table: string, key?: string): any;

/** Запись в журнал сервиса с ограничением частоты. */
declare const log: { info(...items: unknown[]): void; warn(...items: unknown[]): void };
