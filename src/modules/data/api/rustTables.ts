import { errorTextFromJson } from '@/core/access';
import type {
  DataTableDocument,
  DataTableList,
  ProblemDetails,
  SaveRequest,
  VersionContent,
} from '@/shared/contracts/rust';
import { MODEL_FORMAT_VERSION } from '@/shared/contracts/rust/constants';
const base = (project: number) => `/api/editor/rust/data/${project}`;
export async function tableRequest(path: string, method = 'GET', body?: unknown) {
  const response = await fetch(path, {
    method,
    ...(body !== undefined && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) {
    if (response.status === 404 && path.includes('/at?'))
      throw new Error('На этот момент версия таблицы недоступна.');
    const problem: ProblemDetails | null = await response.json().catch(() => null);
    if (problem?.code === 'validation_failed' && Array.isArray(problem.errors))
      throw new Error(problem.errors.map((e) => [e.field, e.message].join(' — ')).join('\n'));
    if (problem?.code === 'version_mismatch')
      throw new Error('Таблица уже изменена. Скопируйте свои правки перед обновлением.');
    if (problem?.code === 'conflict') throw new Error('Имя таблицы уже занято.');
    if (response.status === 413 || response.status === 503)
      throw new Error(errorTextFromJson(response.status, problem));
    if (response.status === 403) throw new Error('Недостаточно прав для работы с таблицей.');
    throw new Error(
      problem?.detail || problem?.title || `Ошибка запроса таблицы (${response.status})`,
    );
  }
  return response;
}
export async function listTables(project: number) {
  const list: DataTableList = await (await tableRequest(base(project))).json();
  if (
    !Array.isArray(list?.items) ||
    list.items.some((i) => !Number.isSafeInteger(i?.id) || i.id < 1 || typeof i.name !== 'string')
  )
    throw new Error('Неверный список таблиц');
  return list.items;
}
export async function tableContent(response: Response) {
  const result: VersionContent<DataTableDocument> = await response.json();
  const doc = result?.document;
  if (
    doc?.v !== MODEL_FORMAT_VERSION ||
    typeof doc.name !== 'string' ||
    !Array.isArray(doc.columns) ||
    !Array.isArray(doc.rows) ||
    !Number.isSafeInteger(result.version?.versionNo) ||
    result.version.versionNo < 1
  )
    throw new Error('Неверный документ или версия таблицы');
  return result;
}
export async function readTable(project: number, id: number) {
  return tableContent(await tableRequest(`${base(project)}/${id}`));
}
export async function saveTable(
  project: number,
  id: number | null,
  version: number,
  document: DataTableDocument,
) {
  const body: SaveRequest<DataTableDocument> = {
    document,
    basedOnVersion: version,
    saveKind: 'manual',
  };
  const res =
    id === null
      ? await tableRequest(base(project), 'POST', document)
      : await tableRequest(`${base(project)}/${id}`, 'PUT', body);
  const savedId = id ?? Number(res.headers.get('Location')?.split('/').pop());
  if (!Number.isSafeInteger(savedId) || savedId < 1)
    throw new Error('Не получен номер созданной таблицы. Обновите список перед повтором.');
  return { id: savedId, ...(await tableContent(res)) };
}
export async function deleteTable(project: number, id: number, version: number) {
  await tableRequest(`${base(project)}/${id}?basedOnVersion=${version}`, 'DELETE');
}
