import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * An error, shown where it happened. In line by default, inside the section that failed. With `float`, it
 * sits over the top of its area (the nearest positioned parent), at the place those classes give.
 */
export function ErrorCard({ message, onDismiss, action, float }: {
  message: string;
  onDismiss: () => void;
  action?: { label: string; onClick: () => void };
  float?: string;
}) {
  const card = (
    <div role="alert" className={cn('pointer-events-auto flex w-full items-start gap-2 rounded-lg border border-danger/30 bg-[#1c1011] py-2 pl-3 pr-1.5 text-xs text-danger', float ? 'max-w-md shadow-lg shadow-black/40' : 'mt-3')}>
      <span className="min-w-0 flex-1 py-0.5">{message}</span>
      {action && (
        <button type="button" className="shrink-0 rounded px-1.5 py-0.5 font-medium underline-offset-2 hover:underline" onClick={action.onClick}>
          {action.label}
        </button>
      )}
      <button type="button" aria-label="Dismiss" className="shrink-0 rounded p-1 text-danger/70 hover:bg-danger/10 hover:text-danger" onClick={onDismiss}>
        <X className="size-3.5" />
      </button>
    </div>
  );
  return float ? <div className={cn('pointer-events-none absolute z-40 flex justify-center', float)}>{card}</div> : card;
}
