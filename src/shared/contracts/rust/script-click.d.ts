// Контракт SCADA v1.15.0. Сгенерировано: cargo xtask gen-contracts. Не править руками.
type ScriptValue = number | boolean | string;
type Quality = "good" | "bad";
interface Scope { $quality(path: string): Quality; readonly $device: string | null; readonly $parent: Scope; [name: string]: any; }
interface ReadonlyScope { $quality(path: string): Quality; readonly $device: string | null; readonly $parent: ReadonlyScope; readonly [name: string]: any; }
interface Project { [name: string]: any; }

/** Свой компонент, только чтение: self.ST, self.V11.ST, self.$quality('ST'). */
declare const self: ReadonlyScope;

/** Проект, только чтение: project.ALARM_LINE1, project['CIP.V101'].ST. */
declare const project: Readonly<Project>;

/** Попросить сервер выполнить действие своего компонента по имени; недостающие аргументы монитор спросит формой. */
declare function runAction(action: string, args?: Record<string, ScriptValue>): void;

/** Открыть сцену проекта по имени с параметрами. */
declare function openScene(scene: string, params?: Record<string, string>): void;

/** Показать меню у точки клика: пункт — действие своего компонента с аргументами. */
declare function showMenu(items: ReadonlyArray<{ label: string; action: string; args?: Record<string, ScriptValue> }>): void;
