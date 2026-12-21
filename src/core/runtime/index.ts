// Скрипты, привязки и шина событий монитора. Общее для редактора (написание и проверка
// скриптов, холст в режиме монитора) и монитора (движок). Без React. Внутри core/runtime
// файлы импортируют друг друга относительно, а не через этот index.
export * from './runtimeEventBus';
export * from './monitorDialogs';

// Скрипты и привязки
export * from './script/bindingScope';
export * from './script/executeBinding';
export * from './script/eventScript';
export * from './script/scriptSyntax';
export * from './script/sceneTarget';
export * from './types/runtimeWrite.types';

// Песочница скриптов схем: воркер, где выполняются привязки и обработчики (#20 п. 1).
export * from './sandbox/scriptSandbox';
export * from './sandbox/testRun';
export type * from './sandbox/protocol';
export type { BindingJob, BindingReply } from './sandbox/rustBinding';
