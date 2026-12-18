import { BUY_CREDITS_URL, pace, resetTime, type Usage } from '@/lib/usage';
import { cn } from '@/lib/utils';

/** A thin monochrome bar. With warn, it turns amber past 80%. A marker draws a thin tick, such as how much of the time has passed. */
export function Meter({ value, label, warn, marker, markerLabel, className }: {
  value: number; label: string; warn?: boolean; marker?: number; markerLabel?: string; className?: string;
}) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className={cn('relative h-1.5 w-full rounded-full bg-white/[0.08]', className)}
      role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div className={cn('h-full rounded-full transition-[width]', warn && percent >= 80 ? 'bg-[#f5a524]' : 'bg-text')} style={{ width: `${percent}%` }} />
      {marker !== undefined && (
        <span title={markerLabel} aria-label={markerLabel} role="img"
          className="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-text ring-2 ring-canvas"
          style={{ left: `${Math.min(100, Math.max(0, marker * 100))}%` }} />
      )}
    </div>
  );
}

/** One rolling limit: name, reset, percent, and a bar with a "now" tick. Amber only when on pace to run out. */
export function LimitMeter({ window, compact }: { window: Usage['windows'][number]; compact?: boolean }) {
  const used = window.used / window.cap;
  const forecast = pace(window);
  return (
    <div className="space-y-1.5">
      <div className={cn('flex justify-between gap-3', !compact && 'text-xs')}>
        <span className="text-mutedtext">{window.name} limit</span>
        <span className="tabular-nums text-faint">
          {window.resetsAt ? `Resets ${resetTime(window.resetsAt)}  ` : ''}
          <span className={forecast?.runsOut ? 'text-[#f5a524]' : 'text-text'}>{Math.round(used * 100)}%</span>
        </span>
      </div>
      <Meter value={used} label={`${window.name} limit used`} warn={Boolean(forecast?.runsOut) || used >= 1}
        marker={forecast?.elapsed} markerLabel={forecast ? `Now: ${forecast.passed}` : undefined} />
    </div>
  );
}

/** The first run-out forecast across the limits, with a way to buy credits. Nothing when on track. */
export function PaceWarning({ usage }: { usage: Usage }) {
  const warning = usage.windows.map(window => pace(window)?.runsOut).find(Boolean);
  if (!warning) return null;
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-[#f5a524]">{warning}</p>
      <button type="button" onClick={() => void window.commandwork?.browser({ action: 'openExternal', url: BUY_CREDITS_URL })}
        className="shrink-0 rounded-full bg-white/[0.08] px-3 py-1 text-text transition-colors hover:bg-white/[0.12]">
        Buy credits
      </button>
    </div>
  );
}
