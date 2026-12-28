import { RustMenuSettings } from './RustMenuSettings';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import type { Component } from '@/shared/contracts/rust/Component';
import { RustComponentTags } from './RustComponentTags';
import { Button } from '@/shared/ui/Button';
import { RustFrames } from './RustFrames';
const ScriptDialog = dynamic(() => import('./RustScriptDialog'), { ssr: false });
export function ComponentTools(props: {
  component: Component;
  root: boolean;
  disabled: boolean;
  id: string;
}) {
  const [open, setOpen] = useState(false);
  const { bindings, actions, reactions } = props.component;
  const title = props.root ? 'Скрипты корня схемы' : 'Скрипты компонента';
  return (
    <div className="space-y-2">
      <RustFrames {...props} />
      <RustComponentTags {...props} />
      <Button className="w-full" size="sm" disabled={props.disabled} onClick={() => setOpen(true)}>
        {title} · {bindings.length + actions.length + reactions.length}
      </Button>
      <RustMenuSettings {...props} />
      {open && <ScriptDialog {...props} title={title} close={() => setOpen(false)} />}
    </div>
  );
}
