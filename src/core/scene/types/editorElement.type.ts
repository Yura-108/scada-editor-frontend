import { PropertyCreateDto } from './tags.types';
import { BindingDto, ElementEvents, TagBinding } from './binding.types';

import type { SceneDocument } from '@/shared/contracts/rust/SceneDocument';

export type SceneType = {
  id: number;
  name: string;
  type: string;
  parent_key: string | null;
  image: string | null;
  children: string[];
  version: number;
  project_id?: number;
  backend?: 'rust';
  rustDocument?: SceneDocument;
  rustVersionKind?: import('@/shared/contracts/rust/VersionKind').VersionKind;
  rustValidation?: {
    warning: boolean;
    issues: (import('@/shared/contracts/rust/FieldError').FieldError & {
      nodeKey?: string;
      label?: string;
    })[];
  };
  rustMerge?: import('@/shared/contracts/rust/MergeReport').MergeReport;
};

// export type Overrides = {
//   x?: number;
//   y?: number;
//   w?: number;
//   h?: number;
//   bg?: string;
//   rotation?: number;
//   visible?: boolean;
//   strokeColor?: string;
//   strokeWidth?: string;
//   opacity?: number;
// }

export type ComponentState = {
  /** Локальный ключ состояния (uuid). Используется React и currentComponentStateByElementKey. */
  id: string;
  /**
   * Идентификатор состояния НА СЕРВЕРЕ — есть только у состояний, пришедших из бэкенда.
   *
   * Отдельное поле, а не `id`, потому что локальный `id` генерируется нами для новых
   * состояний, и отправить такой uuid на сервер нельзя. Обязательство контракта версий
   * (§2 «Что сливается, а что нет»): сущность, пришедшая с `id`, обязана вернуться с тем
   * же `id` — иначе переименование читается как «удалили и создали заново», история
   * теряется, а слияние выдаёт ложный конфликт на ровном месте.
   */
  serverId?: number | string;
  name: string;
  overrides: Record<string, unknown>;
  isDefault?: boolean;
};

export interface ElementScript {
  /**
   * Локальный ключ скрипта. У скриптов, пришедших с сервера, здесь лежит серверный id
   * строкой — на это опирается монитор (`Number(script.id)` в useRuntimeEngine), поэтому
   * поле не переименовываем.
   */
  id: string;
  /**
   * Серверный id — только у скриптов, пришедших из бэкенда. То же обязательство, что у
   * `ComponentState.serverId`: пришло с `id` — вернуть с тем же. Отдельно от `id`, потому
   * что у новых скриптов там uuid, отправлять который нельзя.
   */
  serverId?: number | string;
  name: string;
  content: string;
  /**
   * Показывать ли скрипт пунктом в меню монитора (ПКМ по компоненту). Ставится
   * галочкой «Добавить действие в монитор?» в модалке скрипта и едет на сервер
   * одноимённым полем DTO — внутри скрипта места под флаг нет (`script` — это
   * Java-исходник), а `transformElements` пересобирает скрипты по белому списку,
   * так что «прокатить» признак мимо контракта не получится.
   */
  displayed?: boolean;
  /**
   * Минимальный уровень оператора, которому монитор разрешает этот скрипт (1…10);
   * `null`/нет — уровень 1. Едет полем `access_level` DTO. Проверяет сервер (по prod-выпуску),
   * монитор лишь гасит кнопку заранее. Копии (палитра, вставка) обязаны его сохранить —
   * иначе уровень молча станет 1, а бэкенд этого не заметит.
   */
  accessLevel?: number | null;
}

/**
 * Статические (design-time) данные одной ячейки таблицы. Ключ в LeafElement.cells —
 * `${row}_${col}` (0-based). Живое значение из привязки к тегу переопределяет `value`
 * через useRuntimeOverlayStore.overridesByKey[el.key][`cell_${row}_${col}`] — см. src/core/scene/element/tableCells.ts.
 */
export interface TableCellData {
  value?: string;
  backgroundColor?: string;
  textColor?: string;
  align?: 'left' | 'center' | 'right';
}

/**
 * Свойство-строка таблицы (привязка к тегу или локальный параметр) — отдельный,
 * более лёгкий контракт, чем PropertyCreateDto (у той требуются id/component_id,
 * которых ещё нет на этапе черновика в модалке привязки). Хранится прямо в
 * element.properties (никакого отдельного поля rowBindings). Номер строки — в
 * поле position самого PropertyCreateDto (см. src/core/scene/element/rowBinding.ts),
 * а не закодирован в property_type: тот теперь обычная классификация
 * ("Тег" | "Локальный"), как у всех остальных свойств. tag_id === null — строка
 * без тега (локальный параметр, значение живёт в сессии, а не в ПЛК).
 */
export interface ComponentPropertyDto {
  name: string;
  tag_id: string | null;
  property_type: string;
  value_type: string;
  /** Значение по умолчанию для локальной строки (до первого изменения по WS). */
  default_value?: string;
}

export type ComponentCreateDto = {
  key: string;
  id: number | null;
  name: string;
  children: ComponentCreateDto[];
  version: number;
  type: string;
  parent_key: string | null;
  parent_id: number | null;
  /**
   * `id` — только у скриптов, пришедших с сервера (см. ElementScript.serverId).
   * `displayed` шлём всегда: бэкенд считает список скриптов полным, и снятая
   * галочка обязана дойти так же, как поставленная.
   */
  scripts: {
    id?: number | string;
    name: string;
    script: string;
    displayed?: boolean;
    access_level?: number | null;
  }[];
  bindings: BindingDto[];
  /** `id` — только у событий, пришедших с сервера. */
  events: { id?: number | string; event_type: string; script: string }[];
  states: {
    /** Возвращается только для состояний, пришедших с сервера (см. ComponentState.serverId). */
    id?: number | string;
    name: string;
    image: string;
    isDefault: boolean;
  }[];
  /**
   * Свойства компонента целиком — у ЛЮБОГО типа элемента: отдельного REST-пути у них
   * больше нет. Список задаёт весь набор: чего в нём нет, то бэкенд удаляет
   * (сопоставление сначала по `id`, затем по `name`). Отсутствие поля — «не трогать».
   *
   * У строк таблицы номер строки лежит в `position` (см. src/core/scene/element/rowBinding.ts).
   */
  properties?: PropertyCreateDto[];
};
// Базовый интерфейс для всех элементов на холсте (листья + группы)
export interface BaseCanvasElement {
  /** Снимок рисунка и кадров редактируемого компонента для истории холста. */
  rustInstance?: import('@/shared/contracts/rust/Instance').Instance;
  rustTemplate?: {
    ref: import('@/shared/contracts/rust/TemplateRef').TemplateRef;
    document: import('@/shared/contracts/rust/TemplateDocument').TemplateDocument;
  };
  rustDrawing?: import('@/shared/contracts/rust/Component').Component;
  rustRotation?: number;
  /** Ключи редактируемой фигуры в исходном документе Rust. */
  rustShape?: { component: string; shape: string };
  /** У фигур Rust надпись берётся только из text. */
  explicitShapeText?: true;
  id: number | null;
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Ключи примитивов-членов (рисунок компонента, z-order). Пусто у обычных элементов и «глупых» групп. */
  composition: string[];
  /** true, если группа промоутнута в логический компонент («Создать компонент»). */
  isComponent?: boolean;
  children: string[];
  parentId: number | null;
  parentKey: string | null;
  scripts: ElementScript[];
  bindings: TagBinding[];
  properties: PropertyCreateDto[];
  states: ComponentState[];
  /** Обработчики событий (onClick/onDoubleClick) — JS, исполняются в мониторе. */
  events?: ElementEvents;

  rotation?: number;
  label?: string;
  visible?: boolean;
  bg?: string;
  /**
   * Порядок отрисовки среди соседей (элементов с тем же parentKey), как CSS z-index.
   * Больше — выше. Отсутствует == 0; сортировка стабильная, поэтому при равных
   * значениях порядок остаётся прежним — порядком массива. См. core/scene/element/zOrder.ts.
   */
  zIndex?: number;
  /**
   * Контекстное меню компонента в мониторе (ПКМ): ширина, шрифт, высота пункта. Нет поля
   * или ключа — значение по умолчанию. От состояния не зависит (BASE_ONLY_KEYS), на сервер
   * едет внутри image, как zIndex. См. core/scene/element/monitorMenu.ts.
   */
  monitorMenu?: MonitorMenuSettings;
  /**
   * Оформление тренда (только у `type === "trend"`): окно, шаг сетки и вид перьев. Перья
   * сами — тег-свойства элемента, связь по `name`. Базовый ключ, как monitorMenu: от
   * состояния не зависит, едет внутри image. См. core/scene/element/trendSettings.ts.
   */
  trend?: TrendSettings;
}

export type ElementType =
  | 'polygon'
  | 'circle'
  | 'arc'
  | 'curve'
  | 'line'
  | 'text'
  | 'group'
  | 'custom'
  | 'rectangle'
  | 'path'
  | 'progress_bar'
  | 'checkbox'
  | 'button'
  | 'toggle'
  | 'slider'
  | 'dropdown'
  | 'input'
  | 'gauge'
  | 'table'
  | 'trend'
  | 'chart'
  | 'image';

// Простой элемент (листовой)
export interface LeafElement extends BaseCanvasElement {
  type: ElementType;
  color?: string;
  /** Полигон: вершины; кривая (`curve`): начало, две направляющие, конец.
   *  В обоих случаях ЛОКАЛЬНО относительно `x, y` элемента. */
  points?: number[];
  sides?: number; // for polygon initial generation
  radius?: number; // for circle and regular polygon initial generation

  // Дуга окружности (`arc`). Внешний радиус — общий `radius`, начало дуги — `rotate`,
  // габарит — описанный квадрат 2r×2r (как у круга).
  /** Внутренний радиус: 0 — дуга/сектор, >0 — кольцевой сегмент. */
  innerRadius?: number;
  /** Раствор дуги в градусах, (0…360]. */
  angle?: number;
  /** Замкнуть радиусами — сектор («пирог»). При `innerRadius > 0` не нужен. */
  arcClosed?: boolean;
  size?: number | 'small' | 'medium' | 'large';
  status?: 'open' | 'closed' | 'error' | 'on' | 'off' | 'warning';
  value?: number | string;
  unit?: string;
  precision?: number;
  min?: number; // slider: минимум шкалы
  max?: number; // slider: максимум шкалы
  placeholder?: string; // input: текст-подсказка
  enabled?: boolean; // button: активна ли кнопка
  level?: number;
  fluidColor?: string;
  strokeColor?: string;
  backgroundColor?: string;
  showPercentage?: boolean;
  textColor?: string;
  scaleLines?: boolean;
  fontSize?: number;
  bold?: boolean;
  text?: string;
  /** Текст: true/undefined — ширина по содержимому (перенос только по Enter);
   *  false — фиксированная ширина `w` с переносом по словам (после растягивания). */
  autoWidth?: boolean;
  rx?: number; // скругление углов (border-radius)
  ry?: number;
  orientation?: 'horizontal' | 'vertical'; // для progress_bar

  // Для line
  x1?: number;
  y1?: number;
  x2?: number; // конечная точка X
  y2?: number; // конечная точка Y
  strokeWidth?: number;
  strokeDasharray?: string; // "5 5" для пунктира и т.д.
  arrowStart?: boolean;
  arrowEnd?: boolean;
  background?: boolean;
  align?: string;

  rotate?: number; // градусы
  scaleX?: number; // 1 = норм
  scaleY?: number;
  flipX?: boolean;
  flipY?: boolean;
  opacity?: number; // 0-1

  fontFamily?: string;
  letterSpacing?: number;
  pressed?: boolean;
  checked?: boolean;
  d?: string; // SVG path data

  // Для table
  rows?: number;
  cols?: number;
  showHeader?: boolean;
  headerText?: string;
  alternateRow?: boolean;
  alternateColor?: string;
  headerColor?: string;
  /** Статические данные ячеек по ключу "${row}_${col}". */
  cells?: Record<string, TableCellData>;
  /**
   * Ширины столбцов и высоты строк — ВЕСА, а не координаты: на чтении нормируются
   * к текущим w и (h − headerH), см. src/core/scene/element/tableLayout.ts. Отсутствие поля
   * означает равномерную сетку, поэтому старые таблицы выглядят как раньше.
   */
  colWidths?: number[];
  rowHeights?: number[];
  /** Явная высота шапки; без неё выводится из fontSize, как раньше. */
  headerH?: number;

  // Для chart и trend
  /** Заголовок над областью построения. */
  title?: string;
  chartType?: 'bar' | 'line' | 'area';
  barColor?: string;
  gridColor?: string;
  /** Сетка: undefined — как true. */
  showGrid?: boolean;
  /** Подписи значений над столбцами: undefined — как true. */
  showValues?: boolean;
  /** Тренд: точки на линии. */
  showDots?: boolean;
  /** Тренд: легенда перьев, undefined — как true. */
  showLegend?: boolean;

  // Для gauge: дуга шкалы в градусах от «правой» точки (0°), значение под стрелкой.
  arcStart?: number;
  arcEnd?: number;
  /** Подпись значения: undefined — как true. */
  showValue?: boolean;

  // Для image
  /** Картинка: data-URL или адрес. */
  src?: string;
  objectFit?: 'contain' | 'cover' | 'fill';
  // ... добавляй по мере необходимости
}

// Группа / Faceplate / Container
export interface GroupElement extends BaseCanvasElement {
  type: 'group' | 'faceplate';
  /** Преобразование системы координат компонента Rust вместе с вложенным рисунком. */
  groupTransform?: { rotation?: number; scaleX?: number; scaleY?: number };
  collapsed?: boolean;
  borderStyle?: 'solid' | 'dashed' | 'none';
  borderColor?: string;
  backgroundOpacity?: number;
}

// Общий тип для всех элементов на холсте
export type DiagramElement = LeafElement | GroupElement;

// Схема всего холста
export type CanvasSchema = {
  id: string;
  name: string;
  elements: DiagramElement[];
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type PropertySchema =
  | {
      key: string;
      label: string;
      type: 'number';
      min?: number;
      max?: number;
      step?: number;
      defaultValue?: number;
    }
  | {
      key: string;
      label: string;
      type: 'text';
      defaultValue?: string;
      placeholder?: string;
    }
  | {
      key: string;
      label: string;
      type: 'boolean';
      defaultValue?: boolean;
    }
  | {
      key: string;
      label: string;
      type: 'color';
      defaultValue?: string;
    }
  | {
      key: string;
      label: string;
      type: 'select';
      options: { label: string; value: string }[];
      defaultValue?: string;
    };

/** Оформление одного пера тренда. Нет поля — значение по умолчанию. */
export interface TrendPenStyle {
  color?: string;
  width?: number;
  /**
   * Коэффициент пера: на график, ось, подсказку и легенду идёт `value × k` — так разные
   * единицы приводятся к общей шкале (масса ×0,001 → т). Нет — 1. Своей шкалы у пера больше нет
   * (контракт 2026-09-29-trend-common-scale-contract.md).
   */
  k?: number;
  /**
   * Сдвиг пера: на график идёт `value × k + b` — как `SetStairs(тег, поле, k, b, 0)` старой SCADA.
   * Разводит дискретные сигналы по высоте, чтобы ступеньки 0/5 не лежали друг на друге, и
   * поднимает перо с отрицательным `k` над осью. Нет — 0.
   */
  b?: number;
}

/** Настройка тренда (контракты 2026-09-28-tag-archive, раздел 1, и 2026-09-29-trend-common-scale). */
export interface TrendSettings {
  /** Живое окно, секунды. */
  window?: number;
  /** Шаг сетки и подписей времени по X, секунды. На данные не влияет. */
  step?: number;
  /** Общая шкала Y всего тренда. Не задано — авто по данным всех перьев после `k`. */
  min?: number;
  max?: number;
  /** Ключ — `name` свойства-пера. */
  pens?: Record<string, TrendPenStyle>;
}

/** Контекстное меню компонента в мониторе, px. Пределы — core/scene/element/monitorMenu.ts. */
export interface MonitorMenuSettings {
  /** Ширина плашки; без неё меню по самой длинной подписи. */
  width?: number;
  fontSize?: number;
  /** Минимальная высота пункта (подпись может перенестись на вторую строку). */
  itemHeight?: number;
}
