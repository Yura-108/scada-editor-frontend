import { NextResponse } from 'next/server';

/**
 * Общая часть прокси-роутов истории версий (`/api/editor/history/{docType}/{id}/…`).
 *
 * Путь на бэкенде — `/api/editor/{scenes|templates|automation|data|recipes}/{id}/…`, то есть вид документа
 * подставляется В URL. Поэтому `docType` проверяется белым списком, а не «как пришло»:
 * иначе любой сегмент из адресной строки уезжал бы в путь запроса к бэкенду.
 */

export const EDITOR_BACKEND_URL = process.env.BACKEND_URL_EDITOR || 'http://localhost:8080';

// "projects" — выпуски проекта (docs/contract/2026-09-29-project-release-contract.md): список и
// чтение идут тем же общим контроллером версий. Восстановление проекта бэкенд не поддерживает
// (`restore/{n}` → 400), и интерфейс его не вызывает.
// "recipes" — история рецепта проекта по его `document_id`
// (docs/contract/2026-10-19-recipes-in-project-contract.md).
const DOC_TYPES = ['scenes', 'templates', 'automation', 'data', 'projects', 'recipes'] as const;
export type VersionDocType = (typeof DOC_TYPES)[number];

export const parseDocType = (raw: unknown): VersionDocType | null =>
  typeof raw === 'string' && (DOC_TYPES as readonly string[]).includes(raw)
    ? (raw as VersionDocType)
    : null;

/** id/version_no — только целые: та же проверка, что у scene/[id]/route.ts. */
export const parseId = (raw: unknown): number | null => {
  if (raw === null || raw === undefined || raw === '') return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
};

const MAX_SEGMENT = 512;

/**
 * Один сегмент пути к бэкенду из строки (ключ узла базы каналов `BN1.Танки….TANK1`, UUID),
 * уже закодированный, или `null`. Next раскодирует `%2F` и `..` в параметрах маршрута, и без
 * проверки `DELETE /api/device/..%2F..%2Fauth%2Fadmin%2Fusers%2F5` ушёл бы на другой адрес бэкенда
 * с токеном пользователя (#20 п. 3). `encodeURIComponent` сам по себе не спасает: `..` он не
 * кодирует, и `fetch` поднялся бы на уровень вверх.
 */
export const parsePathSegment = (raw: unknown, maxLength = MAX_SEGMENT): string | null => {
  if (typeof raw !== 'string') return null;
  if (!raw || raw.length > maxLength || raw === '.' || raw === '..') return null;
  if (/[/\\?#\x00-\x1f]/.test(raw)) return null;
  return encodeURIComponent(raw);
};

/** Ответ на кривые сегменты пути — 400 в том же формате `{message}`, что и остальные ошибки. */
export const badPath = (message: string) => NextResponse.json({ message }, { status: 400 });

/**
 * Отдаёт ответ бэкенда как есть.
 *
 * Тела ошибок разбирает клиент: 400 `automation_invalid` несёт список нарушений
 * (`errors[]` с task/field/message), 409 `version_mismatch` — номера версий. Подменять
 * их своим `{message}` нельзя — форма не сможет подсветить поля.
 */
export const passThrough = async (response: Response) => {
  const text = await response.text().catch(() => '');
  return new NextResponse(text || null, {
    status: response.status,
    headers: { 'Content-Type': response.headers.get('content-type') ?? 'application/json' },
  });
};

/**
 * Собирает query для списка версий.
 *
 * `kind` контракт разрешает передавать НЕСКОЛЬКО раз (MANUAL + RESTORE и т.п.),
 * поэтому здесь `getAll`, а не `get` — иначе фильтр молча схлопывался бы до одного вида.
 */
export const buildVersionsQuery = (searchParams: URLSearchParams): string => {
  const out = new URLSearchParams();

  for (const name of ['from', 'to', 'limit']) {
    const value = searchParams.get(name);
    if (value) out.set(name, value);
  }

  for (const kind of searchParams.getAll('kind')) {
    if (kind) out.append('kind', kind);
  }

  const query = out.toString();
  return query ? `?${query}` : '';
};
