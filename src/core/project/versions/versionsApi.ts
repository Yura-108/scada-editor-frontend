import { errorTextFromJson } from '@/core/access';
import type {
  RawRestoreResponse,
  RestoreSceneResponse,
  VersionDocType,
  VersionKind,
  VersionListQuery,
  VersionSummary,
} from '../types/editorVersion.types';
import { rootComponentsOf } from './documentComponents';
import { readRustScene } from '../scenes/rustScene';
import type { VersionInfo } from '@/shared/contracts/rust/VersionInfo';
import type { VersionKind as RustVersionKind } from '@/shared/contracts/rust/VersionKind';
import type { VersionList } from '@/shared/contracts/rust/VersionList';

/**
 * Клиент истории версий документа (сцены и шаблоны) — тонкая обёртка над нашими
 * BFF-роутами `/api/editor/history/{docType}/{id}/…`.
 *
 * Живёт отдельно от стора, потому что этими же вызовами пользуется панель истории,
 * а тащить её через стор ради одного GET не за чем.
 */

const base = (docType: VersionDocType, id: number) => `/api/editor/history/${docType}/${id}`;

/** Достаёт человекочитаемое сообщение из тела ошибки; форма `{message}` — общая для прокси. */
const failure = async (res: Response, fallback: string): Promise<Error> => {
  const text = await res.text().catch(() => '');
  try {
    const parsed = JSON.parse(text);
    if (res.status === 413 || res.status === 503)
      return new Error(errorTextFromJson(res.status, parsed, fallback));
    if (typeof parsed?.message === 'string' && parsed.message) return new Error(parsed.message);
    if (typeof parsed?.detail === 'string' && parsed.detail) return new Error(parsed.detail);
  } catch {
    // не JSON — покажем как есть
  }
  return new Error(`${fallback} (${res.status})`);
};

/**
 * Список версий, свежие первыми.
 *
 * `kinds` уходит несколькими параметрами `kind` — так задан контракт. «Показать ещё»
 * делается повторным вызовом с `to = created_at` последней показанной строки:
 * offset'а нет намеренно, история только дописывается, и курсор по времени не съезжает,
 * если во время листания кто-то сохранил документ.
 */
export const fetchVersions = async (
  docType: VersionDocType,
  id: number,
  { from, to, kinds, limit }: VersionListQuery = {},
): Promise<VersionSummary[]> => {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (limit != null) params.set('limit', String(limit));
  (kinds ?? []).forEach((kind) => params.append('kind', kind));

  const query = params.toString();
  const res = await fetch(`${base(docType, id)}/versions${query ? `?${query}` : ''}`);

  if (!res.ok) throw await failure(res, 'Не удалось загрузить историю версий');

  const data = await res.json().catch(() => null);
  return Array.isArray(data) ? data : [];
};

/** Содержимое версии — та же структура, что у обычного GET документа. */
export const fetchVersionContent = async (
  docType: VersionDocType,
  id: number,
  versionNo: number,
): Promise<Record<string, unknown> | null> => {
  const res = await fetch(`${base(docType, id)}/versions/${versionNo}`);

  if (!res.ok) throw await failure(res, 'Не удалось загрузить версию');

  return res.json().catch(() => null);
};

/** Состояние на момент времени (ближайшая версия не позже `time`, ISO date-time). */
export const fetchVersionAt = async (
  docType: VersionDocType,
  id: number,
  time: string,
): Promise<Record<string, unknown> | null> => {
  const res = await fetch(`${base(docType, id)}/at?time=${encodeURIComponent(time)}`);

  if (!res.ok) throw await failure(res, 'Не удалось загрузить состояние на момент времени');

  return res.json().catch(() => null);
};

/** Восстановление версии: дописывает историю новой версией kind=RESTORE и сразу отдаёт содержимое. */
export const restoreVersionRequest = async (
  docType: VersionDocType,
  id: number,
  versionNo: number,
): Promise<RestoreSceneResponse> => {
  const res = await fetch(`${base(docType, id)}/restore/${versionNo}`, { method: 'POST' });

  if (!res.ok) throw await failure(res, 'Не удалось восстановить версию');

  const data: RawRestoreResponse | null = await res.json().catch(() => null);

  return {
    // В `components` ответа восстановления лежит ДОКУМЕНТ целиком, а не массив
    // (§5 контракта). Проверка `Array.isArray` здесь давала бы пустой массив, то есть
    // восстановление молча стирало бы сцену.
    components: rootComponentsOf(data?.components) as Record<string, unknown>[],
    version_no: typeof data?.version_no === 'number' ? data.version_no : null,
    ...(typeof data?.restored_from === 'number' ? { restored_from: data.restored_from } : {}),
  };
};

/**
 * Текущий номер версии документа = version_no самой свежей записи истории.
 *
 * Отдельный запрос нужен потому, что обычный GET сцены поле `version_no` сегодня не
 * возвращает (вопрос бэкенду открыт). Как только оно там появится, этот вызов станет
 * не нужен — но история уже работает, и завязываться на неё безопаснее.
 * `null` — версий ещё нет, значит это первое сохранение и based_on_version не шлём.
 */
export const fetchCurrentVersion = async (
  docType: VersionDocType,
  id: number,
): Promise<number | null> => {
  const list = await fetchVersions(docType, id, { limit: 1 });
  return list[0]?.version_no ?? null;
};

// Rust передаёт страницу и следующий курсор отдельно от строк истории.
const rustKinds = {
  manual: 'MANUAL',
  autosave: 'AUTOSAVE',
  restore: 'RESTORE',
  system: 'SYSTEM',
} as const satisfies Record<RustVersionKind, VersionKind>;

export function readRustVersion(version: VersionInfo | null | undefined): VersionSummary {
  if (
    !version ||
    !Number.isSafeInteger(version.versionNo) ||
    version.versionNo < 1 ||
    !Object.hasOwn(rustKinds, version.kind) ||
    typeof version.createdAt !== 'string'
  ) {
    throw new Error('Шлюз вернул некорректную запись истории Rust');
  }
  return {
    version_no: version.versionNo,
    kind: rustKinds[version.kind],
    created_at: version.createdAt,
    user_name: version.author ?? '',
    restored_from: version.restoredFrom,
    comment: version.comment,
  };
}

export async function fetchRustSceneVersions(
  projectId: number,
  sceneId: number,
  {
    kinds,
    limit,
    beforeVersion,
  }: Pick<VersionListQuery, 'kinds' | 'limit'> & { beforeVersion?: number },
) {
  const params = new URLSearchParams({ project_id: String(projectId) });
  if (limit != null) params.set('limit', String(limit));
  if (beforeVersion != null) params.set('beforeVersion', String(beforeVersion));
  for (const kind of kinds ?? []) params.append('kind', kind.toLowerCase());

  return fetchRustVersionPage(base('scenes', sceneId), params);
}
export async function fetchRustVersionPage(path: string, params: URLSearchParams) {
  const response = await fetch(path + '/versions?' + params);
  if (!response.ok) throw await failure(response, 'Не удалось загрузить историю версий');
  const data: VersionList | null = await response.json().catch(() => null);
  if (!Array.isArray(data?.items)) throw new Error('Шлюз вернул некорректный список версий Rust');
  const versions = data.items.map(readRustVersion);
  const cursor = data.nextBeforeVersion;
  if (cursor !== undefined && (cursor <= 1 || cursor !== versions.at(-1)?.version_no)) {
    throw new Error('Шлюз вернул некорректный курсор истории Rust');
  }
  return { versions, nextBeforeVersion: cursor ?? null };
}

export async function fetchRustSceneVersion(projectId: number, sceneId: number, versionNo: number) {
  const params = new URLSearchParams({ project_id: String(projectId) });
  const response = await fetch(`${base('scenes', sceneId)}/versions/${versionNo}?${params}`);
  if (!response.ok) throw await failure(response, 'Не удалось загрузить версию');
  const data: { version?: VersionInfo } | null = await response.json().catch(() => null);
  const summary = readRustVersion(data?.version);
  if (summary.version_no !== versionNo) throw new Error('Шлюз вернул другую версию сцены');
  const { elements } = await readRustScene(data, projectId, sceneId);
  return { elements, summary };
}

export async function fetchRustSceneAt(projectId: number, sceneId: number, time: string) {
  const query = new URLSearchParams({ project_id: String(projectId), time });
  const response = await fetch(`${base('scenes', sceneId)}/at?${query}`);
  if (response.status === 404)
    throw new Error('На этот момент сохранённая версия схемы недоступна');
  if (!response.ok)
    throw await failure(response, 'Не удалось загрузить состояние на момент времени');
  const data: { version?: VersionInfo } = await response.json();
  const summary = readRustVersion(data?.version);
  const { elements } = await readRustScene(data, projectId, sceneId);
  return { elements, summary };
}

export async function restoreRustSceneVersion(
  projectId: number,
  sceneId: number,
  versionNo: number,
) {
  const query = new URLSearchParams({ project_id: String(projectId) });
  const response = await fetch(`${base('scenes', sceneId)}/restore/${versionNo}?${query}`, {
    method: 'POST',
  });
  if (!response.ok) throw await failure(response, 'Не удалось восстановить версию');
  try {
    const data: { version?: VersionInfo } = await response.json();
    const summary = readRustVersion(data?.version);
    if (
      summary.kind !== 'RESTORE' ||
      summary.restored_from !== versionNo ||
      summary.version_no <= versionNo
    )
      throw new Error('Некорректная запись восстановления');
    return await readRustScene(data, projectId, sceneId);
  } catch (error) {
    throw new Error(
      'Шлюз подтвердил восстановление. Откройте свежий черновик, чтобы увидеть результат.',
      { cause: error },
    );
  }
}
