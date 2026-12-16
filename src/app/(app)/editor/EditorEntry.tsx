'use client';

import dynamic from 'next/dynamic';

const Editor = dynamic(() => import('./EditorClient'), {
  ssr: false,
});

export default function EditorEntry({ rust }: { rust: boolean }) {
  return <Editor rust={rust} />;
}
