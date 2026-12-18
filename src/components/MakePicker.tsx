import { cn } from '@/lib/utils';
import { KINDS, type MakeKind } from '@/lib/make';

/** What the answer should become, as pills under the composer. Click to choose, click again to clear. */
export function MakePills({ value, onChange }: { value: MakeKind | ''; onChange: (kind: MakeKind | '') => void }) {
  return (
    <div role="group" aria-label="Make" className="mt-2 flex flex-wrap justify-center gap-1.5">
      {KINDS.map(({ kind, icon: Icon, color }) => {
        const chosen = value === kind;
        return (
          <button key={kind} type="button" aria-pressed={chosen} onClick={() => onChange(chosen ? '' : kind)}
            className={cn('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors',
              chosen ? 'border-white/40 bg-white/[0.08] text-text' : 'border-white/[0.1] text-mutedtext hover:border-white/20 hover:text-text')}>
            <Icon className={cn('size-3.5', color)} />
            {kind}
          </button>
        );
      })}
    </div>
  );
}
