'use client';

import { useEffect, useRef, useState } from 'react';

interface Props {
  projectId: number;
  versionNo: number;
  previousNo: number | null;
  loadChanges: (
    projectId: number,
    versionNo: number,
    previousNo: number | null,
  ) => Promise<string[]>;
}

/** Подгружаем снимки только для строк возле области просмотра. */
export function VersionChangeSummary({ projectId, versionNo, previousNo, loadChanges }: Props) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [visible, setVisible] = useState(false);
  const [text, setText] = useState('Загрузка изменений…');

  useEffect(() => {
    if (!ref.current || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
      },
      { rootMargin: '100px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    loadChanges(projectId, versionNo, previousNo).then(
      (changes) => {
        if (!active) return;
        const first = changes.slice(0, 3);
        if (changes.length > 3) first.push('ещё ' + (changes.length - 3));
        setText(first.length ? first.join(' · ') : 'Содержимое не изменилось');
      },
      () => {
        if (active) setText('Сводка недоступна');
      },
    );
    return () => {
      active = false;
    };
  }, [visible, loadChanges, projectId, versionNo, previousNo]);

  return (
    <p ref={ref} className="px-3 pb-2 text-xs text-muted-foreground">
      {text}
    </p>
  );
}
