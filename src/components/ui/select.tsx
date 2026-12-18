import { Check, ChevronDown } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

export type SelectOption = { value: string; label: string };

/** The app's one dropdown, styled like the model picker. Never use a native <select>. */
export function Select({ label, value, options, onChange, disabled, className }: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const current = options.find(option => option.value === value);

  function show(next: boolean) {
    setOpen(next);
    if (next) setActive(Math.max(0, options.findIndex(option => option.value === value)));
  }
  function choose(next: string) {
    onChange(next);
    setOpen(false);
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(index => {
        const next = (index + step + options.length) % options.length;
        list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (options[active]) choose(options[active].value);
    }
  }

  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} aria-haspopup="listbox" disabled={disabled}
          className={cn('flex w-[220px] items-center justify-between gap-2 rounded-lg border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 text-xs text-text outline-none transition-colors hover:bg-white/[0.06] focus-visible:border-white/30 disabled:opacity-40 data-[state=open]:border-white/20', className)}>
          <span className="truncate">{current?.label ?? ''}</span>
          <ChevronDown className="size-3.5 shrink-0 text-mutedtext" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" onKeyDown={onKeyDown}
        className="w-[var(--radix-popover-trigger-width)] min-w-[180px] rounded-xl border-white/[0.1] bg-[#0b0b0d] p-1.5 shadow-2xl">
        <div ref={list} role="listbox" aria-label={label} tabIndex={-1} className="cw-scroll max-h-72 overflow-y-auto outline-none"
          aria-activedescendant={`${label}-${active}`}>
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <div key={option.value} id={`${label}-${index}`} role="option" aria-selected={selected}
                onMouseEnter={() => setActive(index)} onClick={() => choose(option.value)}
                className={cn('flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs',
                  index === active ? 'bg-white/[0.07] text-text' : 'text-mutedtext')}>
                <span className="truncate">{option.label}</span>
                {selected && <Check className="size-3.5 shrink-0 text-text" aria-hidden="true" />}
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
