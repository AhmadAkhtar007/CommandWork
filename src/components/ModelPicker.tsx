import { Check, Cpu, Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { request } from '@/lib/bridge';
import { changeConfig } from '@/state/actions';
import { useAppState } from '@/state/store';
import { Button } from './ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { providerFor } from '@/lib/providers';
import { ProviderLogo } from './ProviderLogo';

type ModelAccess = { plan: string | null; models: Record<string, { group?: string; efforts: string[]; lockedPlan?: string; hidden?: true }> };
let accessCache: Promise<ModelAccess | null> | undefined;
const loadAccess = () => (accessCache ??= request<ModelAccess>('models:access').catch(() => { accessCache = undefined; return null; }));

export function ModelPicker() {
  const { configOptions, configuredModel, running, sessionId, newDraft } = useAppState();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('');
  const [access, setAccess] = useState<ModelAccess | null>(null);

  useEffect(() => { void loadAccess().then(setAccess); }, []);
  const model = configOptions.find((option) => option.category === 'model' && option.options?.length);
  const current = model?.options?.find((option) => option.value === model.currentValue);
  const defaultModel = !sessionId || newDraft ? configuredModel : undefined;
  const displayName = current?.name ?? (model?.currentValue ? String(model.currentValue) : defaultModel ?? 'Model unavailable');

  useEffect(() => {
    const openPicker = () => { if (!running && model?.options?.length && triggerRef.current?.getClientRects().length) setOpen(true); };
    window.addEventListener('cw-open-model-picker', openPicker);
    return () => window.removeEventListener('cw-open-model-picker', openPicker);
  }, [running, model]);

  if (!model?.options) {
    return (
      <div className="flex items-center gap-1.5 text-mutedtext text-[11.5px]">
        <Cpu className="size-3 text-mutedtext" />
        <span>{displayName}</span>
      </div>
    );
  }

  const currentProvider = providerFor(displayName, current?.value ?? (model.currentValue ? String(model.currentValue) : undefined));
  const groups = new Map<string, typeof model.options>();
  for (const option of model.options) {
    if (access?.models[option.value]?.hidden && option.value !== model.currentValue) continue;
    const label = access?.models[option.value]?.group ?? providerFor(option.name, option.value).label;
    const group = groups.get(label) ?? [];
    group.push(option);
    groups.set(label, group);
  }
  const other = groups.get('Other');
  if (other) { groups.delete('Other'); groups.set('Other', other); }
  const highlighted = model.options.find((option) => option.name + ' ' + option.value === active);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 rounded-md px-2 text-[13px] font-normal text-text transition-colors duration-150 hover:bg-white/[0.06] max-w-[240px]"
          disabled={running}
        >
          <ProviderLogo provider={currentProvider} className="text-text" />
          <span className="truncate">{displayName}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[340px] rounded-xl border-white/[0.1] bg-[#0b0b0d] p-1.5 shadow-2xl" align="end">
        <Command value={active} onValueChange={setActive}>
          <CommandInput placeholder="Search models" autoFocus />
          <CommandList>
            <CommandEmpty>No model matches.</CommandEmpty>
            {Array.from(groups, ([provider, options]) => (
              <CommandGroup key={provider} heading={provider}>
                {options.map((option) => {
                  const selected = option.value === model.currentValue;
                  const lockedPlan = selected ? undefined : access?.models[option.value]?.lockedPlan;
                  return (
                    <CommandItem
                      key={option.value}
                      value={option.name + ' ' + option.value}
                      keywords={[provider]}
                      disabled={Boolean(lockedPlan)}
                      className={selected ? 'bg-white/[0.07] text-text' : lockedPlan ? 'opacity-45' : undefined}
                      onSelect={() => {
                        setOpen(false);
                        void changeConfig(model.id, option.value);
                      }}
                    >
                      <ProviderLogo provider={providerFor(option.name, option.value)} className="text-mutedtext" />
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-text">{option.name}</span>
                      {lockedPlan && (
                        <span className="flex shrink-0 items-center gap-1 text-[11px] text-mutedtext">
                          <Lock className="size-3" aria-hidden="true" />Requires {lockedPlan} plan
                        </span>
                      )}
                      {selected && <Check className="size-3.5 shrink-0 text-text" />}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </CommandList>
          {highlighted?.description && (
            <div className="mt-1 truncate border-t border-white/[0.08] px-2 pt-2 pb-1 text-[11.5px] text-mutedtext first-letter:uppercase" title={highlighted.description}>
              {highlighted.description}
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
