import { cn } from '@/lib/utils';
import { KINDS, type MakeKind } from '@/lib/make';

/** What the answer should become, as pills under the composer. Click to choose, click again to clear. */
export function MakePills({ value, onChange }: { value: MakeKind | ''; onChange: (kind: MakeKind | '') => void }) {
  const pill = ({ kind, icon: Icon, color }: (typeof KINDS)[number]) => {
    const chosen = value === kind;
    return (
      <button key={kind} type="button" aria-pressed={chosen} onClick={() => onChange(chosen ? '' : kind)}
        className={cn('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors',
          chosen ? 'border-white/40 bg-white/[0.08] text-text' : 'border-white/[0.1] text-mutedtext hover:border-white/20 hover:text-text')}>
        <Icon className={cn('size-3.5', color)} />
        {kind}
      </button>
    );
  };
  // Files on the first row, pages (dashboard, website) on the second.
  return (
    <div role="group" aria-label="Make" className="mt-2 flex flex-col items-center gap-1.5">
      <div className="flex flex-wrap justify-center gap-1.5">{KINDS.filter(item => !item.row).map(pill)}</div>
      <div className="flex flex-wrap justify-center gap-1.5">{KINDS.filter(item => item.row === 2).map(pill)}</div>
    </div>
  );
}
