/** Shared styles and helpers for the Settings sections. */
import { isNative } from '@/lib/bridge';
import { shortDate, type Usage } from '@/lib/usage';

/** Reports a failure in the Settings error card. */
export type Fail = (reason: unknown, fallback: string) => void;

export const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
export const actionClass = 'rounded-lg border border-white/15 bg-white/[0.03] px-3 py-1.5 text-xs text-text transition-colors hover:bg-white/10 disabled:opacity-40';
export const iconButton = 'grid size-7 shrink-0 place-items-center rounded-md text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text';

/** The plan line and any loading or offline note, shared by Usage and Account. */
export function planText(usage: Usage | null | undefined) {
  const planLine = usage ? `${usage.plan ? `${usage.plan} plan` : 'Your plan'}${usage.renewsAt ? ` · renews ${shortDate(usage.renewsAt)}` : usage.endsAt ? ` · ends ${shortDate(usage.endsAt)}` : ''}` : '';
  const usageNote = usage === undefined
    ? (isNative ? 'Loading…' : 'Available in the desktop app.')
    : usage === null ? "Couldn't reach Command Code. Check that you're signed in and online." : '';
  return { planLine, usageNote };
}
