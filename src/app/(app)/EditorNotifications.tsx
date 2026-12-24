'use client';
import { useEffect } from 'react';
import { logoutToLogin } from '@/core/access';
import { editorWatch } from '@/shared/api/editorWatch';

export function EditorNotifications({ origin }: { origin: string }) {
  useEffect(() => editorWatch.start(origin, logoutToLogin), [origin]);
  return null;
}
