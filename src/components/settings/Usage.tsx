import { useEffect, useState } from 'react';
import { isNative, request } from '@/lib/bridge';
import { loadUsage, money, shortDate, tokens, type Usage } from '@/lib/usage';
import { LimitMeter, Meter, PaceWarning } from '../Meter';
import { cn } from '@/lib/utils';
import { useAppState } from '@/state/store';
import { Card, Segmented, Tile } from './parts';
import { planText } from './helpers';

/** Plan limits with pace, and what you ran on this PC. */
type Stats = {
  days: number;
  totals: { tasks: number; tokens: number; ms: number; files: number };
  series: { day: string; byModel: Record<string, number>; byProject: Record<string, number> }[];
};

const SHADES = ['bg-white/90', 'bg-white/55', 'bg-white/30', 'bg-white/15'];
function UsageChart({ stats, by }: { stats: Stats; by: 'byModel' | 'byProject' }) {
  const totals = new Map<string, number>();
  for (const day of stats.series) for (const [name, value] of Object.entries(day[by])) totals.set(name, (totals.get(name) ?? 0) + value);
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const groups = ranked.length > 4 ? [...ranked.slice(0, 3), 'Other'] : ranked;
  const groupOf = (name: string) => (groups.includes(name) ? name : 'Other');
  const days = stats.series.map(day => {
    const parts = new Map<string, number>();
    for (const [name, value] of Object.entries(day[by])) parts.set(groupOf(name), (parts.get(groupOf(name)) ?? 0) + value);
    return { day: day.day, parts, total: [...parts.values()].reduce((sum, value) => sum + value, 0) };
  });
  const peak = Math.max(1, ...days.map(day => day.total));
  if (!ranked.length) return <p className="py-10 text-center text-xs text-faint">No tasks in the last {stats.days} days.</p>;
  return (
    <div>
      <div role="img" aria-label={`Tokens per day for the last ${stats.days} days`} className="flex h-36 items-end gap-[3px]">
        {days.map(day => (
          <div key={day.day} title={`${shortDate(day.day + 'T12:00')}: ${tokens(day.total)} tokens`}
            className="flex h-full min-w-0 flex-1 flex-col-reverse overflow-hidden rounded-[3px] bg-white/[0.03]">
            {groups.map((name, i) => {
              const value = day.parts.get(name) ?? 0;
              return value ? <div key={name} className={SHADES[i]} style={{ height: `${(value / peak) * 100}%` }} /> : null;
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-faint">
        <span>{shortDate(days[0].day + 'T12:00')}</span><span>Today</span>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {groups.map((name, i) => (
          <li key={name} className="flex items-center gap-1.5 text-xs text-mutedtext">
            <span className={cn('size-2 rounded-sm', SHADES[i])} aria-hidden="true" />{name}
          </li>
        ))}
      </ul>
    </div>
  );
}


export function UsageSection() {
  const { overview } = useAppState();
  const threads = overview?.threads ?? [];
  const [usage, setUsage] = useState<Usage | null | undefined>(undefined);
  const [stats, setStats] = useState<Stats | null>(null);
  const [chartBy, setChartBy] = useState<'byModel' | 'byProject'>('byModel');
  // Read fresh each time the section opens, so an upgrade shows at once.
  useEffect(() => {
    if (!isNative) return;
    void loadUsage().then(setUsage);
    void request<Stats>('usage:stats').then(setStats, () => setStats(null));
  }, []);
  const { planLine, usageNote } = planText(usage);
  return (<>
      <Card title={planLine || 'Plan'}>
        {usageNote ? <p className="py-4 text-xs text-mutedtext">{usageNote}</p> : usage && (
          <div className="space-y-4 py-4 text-xs">
            <PaceWarning usage={usage} />
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-mutedtext">Credits this month</span>
                <span className="tabular-nums text-text">{money(usage.monthly.left)} left{usage.monthly.total ? ` of ${money(usage.monthly.total)}` : ''}</span>
              </div>
              {usage.monthly.total ? <Meter value={usage.monthly.left / usage.monthly.total} label="Monthly credits left" /> : null}
            </div>
            {usage.windows.map(window => <LimitMeter key={window.name} window={window} />)}
          </div>
        )}
      </Card>
      {stats && (<>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Chats" value={String(threads.length)} />
          <Tile label="Tasks, 30 days" value={String(stats.totals.tasks)} />
          <Tile label="Files made" value={String(stats.totals.files)} />
          <Tile label="Time working" value={stats.totals.ms >= 3_600_000 ? `${(stats.totals.ms / 3_600_000).toFixed(1)} h` : `${Math.round(stats.totals.ms / 60_000)} min`} />
        </div>
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-medium text-mutedtext">Tokens per day · {tokens(stats.totals.tokens)} in 30 days</h2>
            <Segmented label="Group by" value={chartBy} onChange={setChartBy}
              options={[{ value: 'byModel', label: 'Model' }, { value: 'byProject', label: 'Project' }]} />
          </div>
          <div className="rounded-xl border border-border bg-card p-4"><UsageChart stats={stats} by={chartBy} /></div>
          <p className="px-1 text-[11px] text-faint">Counted on this PC from tasks run in CommandWork.</p>
        </section>
      </>)}
    </>);
}
