import { useState } from 'react';
import { Check } from 'lucide-react';
import { curatedModes } from '@/lib/modes';
import { changeMode } from '@/state/actions';
import { useAppState } from '@/state/store';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

const trigger = 'flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 text-[13px] text-text transition-colors duration-150 hover:bg-white/[0.06] disabled:pointer-events-none disabled:opacity-40';
const item = 'flex w-full items-center justify-between gap-3 rounded-md p-2 text-left hover:bg-white/10 focus-visible:bg-white/10';

export function PermissionPicker() {
  const { modes, running, phase } = useAppState();
  const [open, setOpen] = useState(false);
  if (!modes?.availableModes.length) return null;
  const { current, options } = curatedModes(modes);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><button type="button" className={trigger} disabled={running || phase !== 'connected'} aria-label={`Permission mode: ${current.name}. ${current.description ?? ''}`} title={current.description}>
      {current.name}
    </button></PopoverTrigger>
    <PopoverContent side="top" align="end" className="w-[min(300px,85vw)] p-2">
      {options.map(mode=><button type="button" key={mode.id} className={item}
        aria-pressed={mode.id === current.id} onClick={()=>{setOpen(false);void changeMode(mode.id);}}>
        <span><span className="block text-sm">{mode.name}</span>{mode.description && <span className="mt-0.5 block text-xs text-mutedtext">{mode.description}</span>}</span>
        {mode.id === current.id && <Check className="size-4 shrink-0 text-accent" />}
      </button>)}
    </PopoverContent>
  </Popover>;
}
