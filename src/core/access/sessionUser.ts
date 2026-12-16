import { create } from 'zustand';

/**
 * Кто вошёл: логин и флаг администратора из JWT (claim `admin`).
 *
 * Значения кладёт `SessionUserBootstrap` из серверного layout: cookie с токеном httpOnly,
 * клиенту его не прочитать. Права по проектам отсюда НЕ берутся — они меняются без
 * перевыпуска токена и приходят в списке проектов (`EditorProject.access`). Флаг админа
 * в токене тоже может устареть; это только удобство, отказывает всё равно бэкенд.
 */
interface SessionUserState {
  login: string;
  admin: boolean;
  rustBackend: boolean;
  setUser: (user: { login: string; admin: boolean; rustBackend?: boolean }) => void;
}

export const useSessionUserStore = create<SessionUserState>((set) => ({
  login: '',
  admin: false,
  rustBackend: false,
  setUser: (user) => set({ ...user, rustBackend: user.rustBackend ?? false }),
}));
