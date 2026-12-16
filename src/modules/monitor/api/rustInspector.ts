import { z } from 'zod';
import type {
  ObjectList,
  ProjectValues,
  InspectorObject,
  TagReading,
} from '@/shared/contracts/rust';
import { RELEASE_VERSION_HEADER } from '@/shared/contracts/rust/constants';
import { monitorRequest, monitorProject, checkRelease, MonitorFailure } from './rustMonitor';

const text = z.string().min(1);
const objects: z.ZodType<ObjectList> = z.object({
  releaseNo: z.int().positive(),
  objects: z.array(
    z.object({
      id: text,
      name: z.string(),
      scene: text,
      sceneName: z.string(),
      tags: z.array(
        z.object({
          name: text,
          label: z.string().optional(),
          path: text,
          valueType: z.enum(['int', 'float', 'bool', 'string']),
          internal: z.boolean(),
        }),
      ),
    }),
  ),
});
const readings: z.ZodType<ProjectValues> = z.object({
  releaseNo: z.int().positive(),
  values: z.array(
    z.object({
      path: text,
      value: z.union([z.number(), z.string(), z.boolean(), z.null()]),
      quality: z.enum(['good', 'bad']),
      ts: z.iso.datetime({ offset: true }).optional(),
    }),
  ),
});

export async function inspectObjects(project: number, release: number, signal?: AbortSignal) {
  const response = await monitorRequest(monitorProject(project) + '/objects', 'GET', signal);
  checkRelease(response, release);
  const result = objects.safeParse(await response.json().catch(() => null));
  if (!result.success || result.data.releaseNo !== release)
    throw new Error('Список объектов не соответствует выпуску');
  return result.data.objects;
}

export async function inspectValues(
  project: number,
  release: number,
  component?: string,
  signal?: AbortSignal,
) {
  const path =
    component === undefined
      ? '/values'
      : '/component-values?' + new URLSearchParams({ componentId: component });
  const response = await monitorRequest(monitorProject(project) + path, 'GET', signal).catch(
    (e) => {
      if (e instanceof MonitorFailure && e.status === 404)
        throw new Error(
          component
            ? 'Компонент не найден или у него нет тегов'
            : 'Проект не запущен на этом экземпляре runtime',
        );
      throw e;
    },
  );
  if (response.headers.has(RELEASE_VERSION_HEADER)) checkRelease(response, release);
  const result = readings.safeParse(await response.json().catch(() => null));
  if (!result.success) throw new Error('Некорректный ответ со значениями тегов');
  if (result.data.releaseNo !== release) throw new Error('Выпуск изменился. Обновите данные.');
  return result.data.values;
}

// Один путь может быть привязан к нескольким свойствам. Сохраняем их названия и порядок.
export function inspectorRows(values: TagReading[], object?: InspectorObject) {
  if (!object) return values.map((reading) => ({ path: reading.path, reading, tag: undefined }));
  const byPath = new Map(values.map((r) => [r.path, r]));
  return object.tags.map((tag) => ({ path: tag.path, tag, reading: byPath.get(tag.path) }));
}
