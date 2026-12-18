import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { changeConfig, send } from '@/state/actions';
import { useAppState } from '@/state/store';
import { isNative } from '@/lib/bridge';
import { loadUsage, openSettings, tokens, type Usage } from '@/lib/usage';
import { cn } from '@/lib/utils';
import { LimitMeter, Meter, PaceWarning } from './Meter';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

/** The context ring: how full this chat is, and behind it context, plan limits and effort in one panel. */
export function UsagePanel() {
  const { contextUsage, configOptions, running, sessionId } = useAppState();
  const [usage, setUsage] = useState<Usage | null>();
  const fraction = contextUsage?.size ? Math.min(1, contextUsage.used / contextUsage.size) : 0;
  const percent = Math.round(fraction * 100);
  const ring = percent >= 80 ? '#f5a524' : 'var(--color-text)';
  const effort = configOptions.find(option => option.category === 'thought_level' && option.options?.length);

  return (
    <Popover onOpenChange={open => { if (open && isNative) void loadUsage().then(setUsage); }}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={contextUsage ? `Context ${percent}% used` : 'Context and usage'} title={contextUsage ? `Context ${percent}% used` : 'Context and usage'}
          className="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-white/[0.06]">
          <span className="size-3.5 rounded-full p-[2px]" style={{ background: `conic-gradient(${ring} ${percent}%, rgb(255 255 255 / 0.16) 0)` }}>
            <span className="block size-full rounded-full bg-card" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-80 space-y-4 p-4 text-[12.5px]">
        <section aria-label="Context" className="space-y-2">
          <p className="font-medium text-text">Context</p>
          <div className="flex items-baseline justify-between gap-3">
            <span className={percent >= 80 ? 'text-[#f5a524]' : 'text-text'}>{contextUsage ? `${percent}% used` : 'Empty'}</span>
            {contextUsage && <span className="tabular-nums text-faint">{tokens(contextUsage.used)} / {tokens(contextUsage.size)}</span>}
          </div>
          <Meter value={fraction} label="Context used" warn />
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-faint">Long chats are summarised when full.</span>
            <button type="button" disabled={running || !sessionId || !contextUsage}
              onClick={() => void send('/compact')}
              className="shrink-0 rounded-md border border-white/15 px-2.5 py-1 text-[12px] text-text transition-colors hover:bg-white/[0.08] disabled:opacity-40">
              Compact
            </button>
          </div>
        </section>

        {isNative && (
          <section aria-label="Plan usage" className="space-y-2.5 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between">
              <p className="font-medium text-text">Plan usage{usage?.plan ? <span className="font-normal text-faint"> · {usage.plan}</span> : null}</p>
              <button type="button" onClick={() => openSettings('Usage')} className="inline-flex items-center gap-1 text-faint transition-colors hover:text-text">
                See all <ArrowRight className="size-3" />
              </button>
            </div>
            {usage === undefined ? <p className="text-faint">Loading…</p>
              : usage === null ? <p className="text-faint">Couldn't reach Command Code.</p>
                : <>
                  <PaceWarning usage={usage} />
                  {usage.windows.map(window => <LimitMeter key={window.name} window={window} compact />)}
                </>}
          </section>
        )}

        {effort?.options && (
          <section aria-label="Effort" className="space-y-2 border-t border-white/[0.08] pt-4">
            <p className="font-medium text-text">Effort</p>
            <div className="flex rounded-lg bg-black/30 p-0.5 ring-1 ring-white/[0.06]" role="radiogroup" aria-label="Effort">
              {effort.options.map(option => (
                <button key={option.value} type="button" role="radio" aria-checked={option.value === effort.currentValue} disabled={running}
                  onClick={() => void changeConfig(effort.id, option.value)}
                  className={cn('flex-1 rounded-md px-1.5 py-1 text-[12px] transition-colors disabled:opacity-40',
                    option.value === effort.currentValue ? 'bg-white/[0.12] text-text' : 'text-mutedtext hover:text-text')}>
                  {option.name}
                </button>
              ))}
            </div>
          </section>
        )}
      </PopoverContent>
    </Popover>
  );
}
