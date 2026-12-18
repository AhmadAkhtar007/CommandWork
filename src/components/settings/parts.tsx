import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      {title && <h2 className="px-1 text-xs font-medium text-mutedtext">{title}</h2>}
      <div className="rounded-xl border border-border bg-card px-4">{children}</div>
    </section>
  );
}

export function Row({ label, description, children }: { label: string; description: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-border py-4 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-medium text-text">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-mutedtext">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: (next: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-label={label} aria-checked={checked}
      className={cn('relative h-6 w-10 rounded-full transition-colors', checked ? 'bg-on' : 'bg-white/15')}
      onClick={() => onChange(!checked)}>
      <span className={cn('absolute top-1 size-4 rounded-full bg-white transition-all', checked ? 'right-1' : 'left-1')} />
    </button>
  );
}

export function Segmented<T extends string>({ value, options, label, onChange }: { value: T; options: { value: T; label: string }[]; label: string; onChange: (next: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-black/30 p-0.5 ring-1 ring-white/[0.06]">
      {options.map(option => (
        <button key={option.value} type="button" role="radio" aria-checked={value === option.value} onClick={() => onChange(option.value)}
          className={cn('rounded-md px-2.5 py-1 text-xs transition-colors', value === option.value ? 'bg-white/[0.12] text-text' : 'text-mutedtext hover:text-text')}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3">
      <p className="text-xs text-mutedtext">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-text">{value}</p>
    </div>
  );
}

/** How the user likes work done, as plain text: everywhere, or only in the open project. */