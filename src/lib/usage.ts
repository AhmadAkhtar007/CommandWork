import { request } from './bridge';

/** Plan, monthly credits and rolling limits, from Command Code's billing API (server: accountUsage). */
export type Usage = {
  plan: string | null;
  monthly: { left: number; total: number | null };
  renewsAt: string | null;
  endsAt: string | null;
  windows: { name: string; used: number; cap: number; resetsAt: number | null }[];
};

/** Null when Command Code can't be reached. */
export const loadUsage = () => request<Usage | null>('account:usage').catch(() => null);

export const money = (value: number) => `$${value.toFixed(2)}`;
export const shortDate = (value: string | number) => new Date(value).toLocaleDateString([], { month: 'short', day: 'numeric' });

/** "5:50 PM" today, otherwise "Dec 24, 2:00 AM". */
export function resetTime(value: number) {
  const date = new Date(value);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString() ? time : `${shortDate(value)}, ${time}`;
}

/** Compact token counts: 346.2K, 1.2M. */
export const tokens = (value: number) =>
  new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value);

/** Opens Settings on a section, from anywhere. */
export const openSettings = (section: string) =>
  window.dispatchEvent(new CustomEvent('cw-open-settings', { detail: section }));

/** Where Command Code sells credits. */
export const BUY_CREDITS_URL = 'https://commandcode.ai/pricing';

const WINDOW_MS: Record<string, number> = { '5-hour': 5 * 3_600_000, Weekly: 7 * 86_400_000 };

/** "Sunday morning", or "around 9:40 PM" today. */
function when(time: number, now: number) {
  const date = new Date(time);
  if (date.toDateString() === new Date(now).toDateString()) return `around ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  const hour = date.getHours();
  const part = hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';
  return `${date.toLocaleDateString([], { weekday: 'long' })} ${part}`;
}

/**
 * How far through its window a limit is ("now"), and when it runs out at the current pace.
 * runsOut is set only when that comes before the reset.
 */
export function pace(window: Usage['windows'][number], now = Date.now()) {
  const length = WINDOW_MS[window.name];
  if (!length || !window.resetsAt || window.cap <= 0) return null;
  const elapsedMs = Math.min(length, Math.max(0, length - (window.resetsAt - now)));
  const elapsed = elapsedMs / length;
  const used = Math.min(window.used, window.cap);
  let runsOut: string | undefined;
  // Too early in the window to judge, nothing used, or already out: no forecast.
  if (elapsed >= 0.05 && used > 0 && used < window.cap) {
    const at = now + (window.cap - used) / (used / elapsedMs);
    if (at < window.resetsAt) runsOut = `At this pace you'll run out ${when(at, now)}, before the ${resetTime(window.resetsAt)} reset.`;
  }
  const passed = window.name === 'Weekly' ? `day ${Math.max(1, Math.ceil(elapsedMs / 86_400_000))} of 7`
    : `${Math.floor(elapsedMs / 3_600_000)} hr ${Math.floor(elapsedMs / 60_000) % 60} min of 5 hr`;
  return { elapsed, runsOut, passed };
}
