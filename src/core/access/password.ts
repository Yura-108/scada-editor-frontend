import { PASSWORD_MAX_BYTES } from '@/shared/contracts/rust/constants';
/**
 * Проверка нового пароля — общая для смены своего пароля (шапка) и админки (создание
 * пользователя, сброс пароля). Те же пределы, что проверяет auth (`ChangePasswordDto`).
 */
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 100;

export const passwordProblem = (password: string, rust = false): string | null => {
  const length = rust ? [...password].length : password.length;
  if (rust && !password.trim()) return 'Пароль не может состоять только из пробелов';
  return length < PASSWORD_MIN
    ? `Пароль — не короче ${PASSWORD_MIN} символов`
    : length > PASSWORD_MAX
      ? `Пароль — не длиннее ${PASSWORD_MAX} символов`
      : rust && new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES
        ? `Пароль занимает больше ${PASSWORD_MAX_BYTES} байт в UTF-8`
        : null;
};
