// «Данные»: таблицы данных проекта (столбцы, строки), переменные, история версий.
// Снаружи нужна только страница раздела: проект ей передаёт `app/(app)/data`.
// Внутри модуля файлы импортируют друг друга относительно, а не через этот index.
export { DataPage } from './ui/DataPage';
export * from './types/projectData.types';
export { RustDataPage } from './ui/RustDataPage';
