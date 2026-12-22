import type { DeviceParamsLayoutType } from '../types/nodeTypes';
import type { NodeParamType, NodeType } from '../types/channelsTypes';
import { errorTextFromJson } from '@/core/access';
import { rustProblemOf } from '@/shared/api/rustProblem';

/**
 * Запросы базы каналов (`/api/device/*`, блокировки `/api/lock`, `/api/unlock`).
 * Сторы и действия зовут их и сами решают, что показать пользователю.
 */

/**
 * Разбирает ответ и бросает ошибку с сообщением бэкенда при не-2xx.
 *
 * Мутации базы каналов раньше вообще не проверяли `res.ok`: тело ошибки
 * парсилось как DTO и подмешивалось в состояние как настоящий узел
 * (`nodeDTO.key.split` падал с TypeError), либо изменение молча не применялось.
 */
const parseOk = async <T>(res: Response, fallback: string): Promise<T> => {
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // тело не JSON — сообщение возьмём из текста
  }

  if (!res.ok) {
    throw new Error(
      errorTextFromJson(res.status, body, text.slice(0, 200) || `${fallback} (${res.status})`),
    );
  }

  return body as T;
};

export const errorMessage = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

export type DeviceTemplateList = { templates: { key: number; value: string }[] };

export const fetchParamLayout = async (): Promise<DeviceParamsLayoutType[]> => {
  const res = await fetch('/api/device/param/layout');
  const data = await parseOk<{ descriptions: DeviceParamsLayoutType[] }>(
    res,
    'Не удалось загрузить типы параметров',
  );
  return data.descriptions;
};

/** Узлы и параметры проекта целиком (без собственных параметров самого проекта). */
export const fetchFullHierarchy = async (project: string) => {
  const res = await fetch(`/api/device/fullHierarchy?project=${encodeURIComponent(project)}`);

  return parseOk<{ nodes: { key: string }[]; params: NodeParamType[] }>(
    res,
    `Ошибка загрузки: ${project}`,
  );
};

/** Прямые дети площадки с параметрами; null — ответ не 2xx. */
export const fetchSiteHierarchy = async (
  site: string,
): Promise<{ params?: NodeParamType[] } | null> => {
  const res = await fetch(`/api/device/hierarchy?site=${encodeURIComponent(site)}`);
  if (!res.ok) return null;
  return res.json();
};

export const fetchDeviceTemplates = async (): Promise<DeviceTemplateList> => {
  const res = await fetch('/api/device/template');
  return parseOk<DeviceTemplateList>(res, 'Не удалось загрузить шаблоны устройств');
};

/** Возвращает ключи, которые удалось заблокировать (чужие блокировки не попадут). */
export const lockDevices = async (keys: string[]): Promise<string[]> => {
  const res = await fetch('/api/lock/', {
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
    body: JSON.stringify(keys),
  });
  return parseOk<string[]>(res, 'Не удалось начать редактирование');
};

/** Возвращает ключи, с которых блокировка снята. */
export const unlockDevices = async (keys: string[]): Promise<string[]> => {
  const res = await fetch('/api/unlock/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(keys),
  });
  return parseOk<string[]>(res, 'Не удалось снять блокировку');
};

export const createDeviceRequest = async (node: {
  type: number;
  idNode: string;
  parentKey: string;
}) => {
  const res = await fetch('/api/device/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(node),
  });
  return parseOk<{ nodeDTO: NodeType; params: NodeParamType[] }>(res, 'Не удалось создать узел');
};

export class DeviceCascadeRequired extends Error {}

export const deleteDeviceRequest = async (key: string, cascade = false) => {
  const query = cascade ? '?cascade=true' : '';
  const res = await fetch(`/api/device/${encodeURIComponent(key)}${query}`, { method: 'DELETE' });
  if (!cascade && res.status === 409) {
    const body = await res
      .clone()
      .json()
      .catch(() => null);
    if (rustProblemOf(body)?.code === 'conflict') {
      throw new DeviceCascadeRequired(errorTextFromJson(res.status, body, 'У узла есть потомки'));
    }
  }
  await parseOk(res, 'Не удалось удалить узел');
};

export const deleteImportedProjectRequest = async (site: string, project: string) => {
  const res = await fetch(
    `/api/device/import/${encodeURIComponent(site)}/${encodeURIComponent(project)}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    // 409 — проект создан не импортом, 404 — его уже нет. Текст бэкенда объясняет
    // причину точнее любого нашего.
    const body = await res.json().catch(() => null);
    throw new Error(
      errorTextFromJson(res.status, body, `Не удалось удалить базу каналов (${res.status})`),
    );
  }
};

/** Удаление параметра с проверкой ответа (пункт меню «Удалить»). */
export const deleteParamRequest = async (key: string) => {
  const res = await fetch(`/api/device/param/${encodeURIComponent(key)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });
  await parseOk(res, 'Не удалось удалить параметр');
};

export const createParamRequest = async (param: {
  id: number;
  value: string;
  parentKey: string;
}) => {
  const res = await fetch('/api/device/param/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(param),
  });
  if (!res.ok)
    throw paramFailure(
      await res.json().catch(() => null),
      res.status,
      'Не удалось добавить параметр',
    );
  return parseOk<NodeParamType>(res, 'Не удалось добавить параметр');
};

export class ParamValidationError extends Error {
  constructor(
    message: string,
    readonly fields: Map<string, string>,
  ) {
    super(message);
  }
}

/** Индекс Rust относится к порядку отправки, который может отличаться от сетки. */
function paramFailure(
  body: unknown,
  status: number,
  fallback: string,
  changes?: { key: string }[],
) {
  const message = errorTextFromJson(status, body, fallback);
  const problem = rustProblemOf(body);
  const fields = new Map<string, string>();
  if (status === 400 && problem?.code === 'validation_failed' && Array.isArray(problem.errors)) {
    for (const item of problem.errors) {
      if (
        typeof item?.field !== 'string' ||
        typeof item.message !== 'string' ||
        !item.message.trim()
      )
        continue;
      const match = /^items\[(\d+)\]\.value$/.exec(item.field);
      const key = changes
        ? match && changes[Number(match[1])]?.key
        : item.field === 'value'
          ? 'value'
          : null;
      if (key && !fields.has(key)) fields.set(key, item.message);
    }
  }
  return fields.size ? new ParamValidationError(message, fields) : new Error(message);
}

/** Сохраняет значения параметров; ответ — `{value: [{key, value}, …]}`. */
export const patchParamsRequest = async (changes: { key: string; value: string }[]) => {
  const res = await fetch('/api/device/param', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: changes }),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw paramFailure(error, res.status, 'Ошибка сохранения параметров', changes);
  }

  return res.json(); // ожидаем { value: [ { key, value }, ... ] }
};
