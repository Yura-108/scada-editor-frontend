'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useSectionHelpHidden } from '@/shared/lib/sectionHelpVisibility';
import { Banner } from '@/shared/ui/Banner';
import { IconButton } from '@/shared/ui/IconButton';
import type { SectionHelp } from '@/shared/ui/page/PageHelp';

const KEY = 'scada.section-help.intro.automation';
let shownInTab = false;

export function AutomationHelpIntro({ help, sectionId }: { help: SectionHelp; sectionId: string }) {
  const hidden = useSectionHelpHidden(sectionId);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (hidden || shownInTab) return;
    try {
      if (window.localStorage.getItem(KEY)) return;
    } catch {
      // При недоступном хранилище достаточно памяти вкладки.
    }

    const frame = requestAnimationFrame(() => {
      shownInTab = true;
      try {
        window.localStorage.setItem(KEY, '1');
      } catch {
        // При повторном входе в этой вкладке подсказка уже не откроется.
      }
      setOpen(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [hidden]);

  if (hidden || !open) return null;
  return (
    <Banner
      layout="bar"
      tone="info"
      title={<span className="text-foreground">{help.title}</span>}
      actions={<IconButton icon={X} label="Свернуть справку" onClick={() => setOpen(false)} />}
    >
      {help.body}
    </Banner>
  );
}
