import type { FieldError } from '@/shared/contracts/rust/FieldError';
import type { ForbiddenReason } from '@/shared/contracts/rust/ForbiddenReason';
import { rustProblemOf } from '@/shared/api/rustProblem';
import type { AccessDenial, DenyReason } from './types/access.types';

/**
 * Отказы в доступе. Бэкенд (editor, runtime, channel, auth) отвечает одинаково:
 * `403 {error: "FORBIDDEN", reason, requiredLevel?}`, а `NO_USER` — тем же телом с 401.
 * Поля `message` в таком теле нет, поэтому без перевода тост показывал сырой JSON.
 */

const REASON_TEXT: Record<DenyReason, string> = {
  NO_USER: 'Сеанс истёк — войдите заново',
  NO_PROJECT_ACCESS: 'Нет доступа к проекту',
  NO_OPERATE: 'Нет права управления',
  NO_EDIT: 'Только просмотр — сохранение недоступно',
  LEVEL_TOO_LOW: 'Недостаточный уровень доступа',
  PATH_NOT_ALLOWED: 'Нет доступа к этой ветке базы каналов',
  NOT_ADMIN: 'Только для администратора',
  USER_DISABLED: 'Учётная запись отключена',
  ACCESS_NOT_READY: 'Сервер запускается, повторите через несколько секунд',
};

export const isAccessDenial = (body: unknown): body is AccessDenial =>
  !!body &&
  typeof body === 'object' &&
  (body as { error?: unknown }).error === 'FORBIDDEN' &&
  typeof (body as { reason?: unknown }).reason === 'string';

/** «Нужен уровень доступа N» — общая подпись для кнопок и отказов. */
export const levelRequiredText = (level: number) => `Нужен уровень доступа ${level}`;

/** Текст отказа по `reason`; неизвестная причина — как есть. */
export const describeDenial = (denial: {
  reason: string;
  requiredLevel?: number | null;
}): string => {
  if (denial.reason === 'LEVEL_TOO_LOW' && typeof denial.requiredLevel === 'number') {
    return levelRequiredText(denial.requiredLevel);
  }
  return REASON_TEXT[denial.reason as DenyReason] ?? `Доступ запрещён (${denial.reason})`;
};

/** Сервер ещё не загрузил права после рестарта: это не отказ, запрос надо повторить. */
export const isAccessNotReady = (body: unknown): boolean =>
  isAccessDenial(body) && body.reason === 'ACCESS_NOT_READY';

const DENIALS: Record<ForbiddenReason, string> = {
  no_project_access: 'Нет доступа к проекту',
  no_edit: 'Только просмотр — сохранение недоступно',
  no_operate: 'Нет права управления',
  level_too_low: 'Недостаточный уровень доступа',
  not_admin: 'Только для администратора',
  path_not_allowed: 'Нет доступа к этой ветке базы каналов',
  no_template_library: 'Нет права на изменение библиотеки шаблонов',
  origin_not_allowed: 'Этот адрес фронтенда не разрешён на сервере',
  tag_not_in_project: 'Тег не входит в проект',
  write_not_allowed: 'Запись запрещена',
  not_writable: 'Тег недоступен для записи',
};

function isFieldError(value: unknown): value is FieldError {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<FieldError>;
  return (
    typeof item.field === 'string' && typeof item.message === 'string' && Boolean(item.message)
  );
}

function rustErrorText(problem: Record<string, unknown> & { code: string }): string | undefined {
  const { code, reason, requiredLevel, detail, errors } = problem;
  switch (code) {
    case 'forbidden':
      if (reason === 'level_too_low' && typeof requiredLevel === 'number') {
        return levelRequiredText(requiredLevel);
      }
      return typeof reason === 'string' && Object.hasOwn(DENIALS, reason)
        ? DENIALS[reason as ForbiddenReason]
        : 'Доступ запрещён';
    case 'unauthorized':
      return 'Сеанс истёк — войдите заново';
    case 'validation_failed': {
      const fieldError = Array.isArray(errors) ? errors.find(isFieldError) : undefined;
      if (fieldError) {
        return fieldError.field ? `${fieldError.field}: ${fieldError.message}` : fieldError.message;
      }
      return typeof detail === 'string' && detail ? detail : 'Некорректный запрос';
    }
    case 'payload_too_large': {
      const bytes = problem.limitBytes;
      if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes <= 0)
        return 'Запрос слишком большой. Уменьшите размер данных.';
      const mib = bytes / (1024 * 1024);
      const limit = Number.isInteger(mib) ? `${mib} МиБ` : `${bytes} байт`;
      return `Запрос слишком большой. Допустимый размер — до ${limit}.`;
    }
    case 'service_unavailable':
      if (reason === 'dependency_unavailable') {
        const seconds = problem.retryAfterSeconds;
        return typeof seconds === 'number' && Number.isSafeInteger(seconds) && seconds >= 0
          ? `Сервис временно недоступен. Повторите запрос через ${seconds} с.`
          : 'Сервис временно недоступен. Повторите запрос позже.';
      }
      return reason === 'access_not_ready'
        ? 'Сервер запускается, повторите через несколько секунд'
        : 'Сервис временно недоступен, повторите позже';
    case 'not_found':
    case 'unsupported_media_type':
    case 'rate_limited':
    case 'version_mismatch':
    case 'merge_conflict':
    case 'conflict':
      return typeof detail === 'string' && detail ? detail : undefined;
    default:
      return undefined;
  }
}

function structuredErrorText(data: unknown, fallback: string): string | undefined {
  if (isAccessDenial(data)) return describeDenial(data);
  const problem = rustProblemOf(data);
  if (problem) return rustErrorText(problem) ?? fallback;
  const message = (data as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : undefined;
}

/** Человеческий текст ошибки из старого BFF-конверта или RFC 9457. */
export const errorTextFromBody = (status: number, text: string): string => {
  try {
    const message = structuredErrorText(JSON.parse(text), `Ошибка ${status}`);
    if (message) return message;
  } catch {
    // тело не JSON — покажем как есть (обрезано)
  }
  return `Ошибка ${status}${text ? `: ${text.slice(0, 200)}` : ''}`;
};

/** То же для `Response`; тело читается, так что ответ дальше использовать нельзя. */
export const readBackendError = async (res: Response): Promise<string> =>
  errorTextFromBody(res.status, await res.text().catch(() => ''));

/** Для уже разобранного JSON-тела (`data?.message ?? …` в старых местах). */
export const errorTextFromJson = (status: number, data: unknown, fallback?: string): string => {
  const defaultMessage = fallback ?? `Ошибка ${status}`;
  return structuredErrorText(data, defaultMessage) ?? defaultMessage;
};
