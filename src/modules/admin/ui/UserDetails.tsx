'use client';

import React, { useState } from 'react';
import { KeyRound, LogOut, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/Button';
import { confirmModal, promptModal } from '@/shared/ui/dialog/confirmModal';
import { logoutToLogin, passwordProblem, useSessionUserStore } from '@/core/access';
import {
  deleteUser,
  resetUserPassword,
  revokeUserSessions,
  updateUser,
  type AdminUser,
} from '../api/adminApi';
import { GrantsTable } from './GrantsTable';
import { Checkbox } from '@/shared/ui/field/Checkbox';

export function UserDetails({
  user,
  onChanged,
  onDeleted,
}: {
  user: AdminUser;
  onChanged: (u: AdminUser) => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const myLogin = useSessionUserStore((s) => s.login);

  const rust = user.templateLibrary !== undefined;
  const patch = async (next: { enabled: boolean; admin: boolean; templateLibrary?: boolean }) => {
    setBusy(true);
    try {
      const updated = await updateUser(user.id, { templateLibrary: user.templateLibrary, ...next });
      onChanged(updated);
      if (rust && user.login === myLogin) {
        if (!updated.enabled) await logoutToLogin();
        else if (!updated.admin) window.location.replace('/');
      }
    } catch (err) {
      // 409 — последний администратор: текст бэкенда объясняет.
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async () => {
    const password = await promptModal({
      title: `Новый пароль для «${user.login}»`,
      description: 'Пользователь войдёт с ним и сможет сменить его в меню пользователя.',
      password: true,
      label: rust ? 'Новый пароль (6–100 символов, до 72 байт)' : 'Новый пароль (6–100 символов)',
      confirmLabel: 'Сбросить пароль',
    });
    if (password == null) return;
    const problem = passwordProblem(password, rust);
    if (problem) {
      toast.error(problem);
      return;
    }
    try {
      await resetUserPassword(user.id, password);
      toast.success('Пароль сброшен');
      if (rust && user.login === myLogin) await logoutToLogin();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleRevokeSessions = async () => {
    const self = user.login === myLogin;
    const ok = await confirmModal({
      title: `Завершить сеансы «${user.login}»?`,
      description: self
        ? 'Все ваши входы, включая этот, закончатся сразу — придётся войти заново.'
        : 'Все входы пользователя закончатся сразу, на всех устройствах: ему придётся войти заново.',
      confirmLabel: 'Завершить сеансы',
      danger: true,
    });
    if (!ok) return;
    try {
      await revokeUserSessions(user.id);
      toast.success('Сеансы завершены');
      if (self) await logoutToLogin();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleDelete = async () => {
    const ok = await confirmModal({
      title: `Удалить пользователя «${user.login}»?`,
      description:
        'Учётная запись и все её права в проектах будут удалены. Отключить пользователя можно и без удаления.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteUser(user.id);
      toast.success(`Пользователь «${user.login}» удалён`);
      onDeleted();
      if (rust && user.login === myLogin) await logoutToLogin();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="text-lg font-semibold">{user.login}</h2>
        <Checkbox
          checked={user.enabled}
          disabled={busy}
          onChange={(e) => void patch({ enabled: e.target.checked, admin: user.admin })}
          label="Включён"
        />
        <Checkbox
          title="Администратору можно всё, уровень 10"
          checked={user.admin}
          disabled={busy}
          onChange={(e) => void patch({ enabled: user.enabled, admin: e.target.checked })}
          label="Администратор"
        />
        {rust && (
          <Checkbox
            checked={!!user.templateLibrary}
            disabled={busy}
            onChange={(e) =>
              void patch({
                enabled: user.enabled,
                admin: user.admin,
                templateLibrary: e.target.checked,
              })
            }
            label="Библиотека шаблонов"
          />
        )}
        <div className="flex-1" />
        <Button size="sm" onClick={() => void handleResetPassword()}>
          <KeyRound size={14} />
          Сбросить пароль
        </Button>
        <Button size="sm" onClick={() => void handleRevokeSessions()}>
          <LogOut size={14} />
          Завершить сеансы
        </Button>
        {/* Удаление — отдельно от обычных действий: черта и отступ, чтобы не попасть случайно. */}
        <div aria-hidden className="mx-2 h-6 w-px bg-border" />
        <Button variant="danger" size="sm" onClick={() => void handleDelete()}>
          <Trash2 size={14} />
          Удалить
        </Button>
      </div>
      {user.admin ? (
        <p className="text-sm text-muted-foreground">
          Администратору доступно всё во всех проектах (уровень 10); права по проектам не нужны.
        </p>
      ) : (
        <GrantsTable userId={user.id} />
      )}
    </div>
  );
}
