import { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import type { ToolItem } from '@/lib/types';
import { formatDurationSeconds, parseSemanticAction, stepLabel } from '@/lib/tool-label';
import { cn } from '@/lib/utils';

export function ToolRow({ item, now }: { item: ToolItem; now?: number }) {
  const [open, setOpen] = useState(false);
  const semantic = parseSemanticAction(item.title, item.detail || item.output);
  const expandable = Boolean(item.detail || item.output);

  const isInProgress = item.status === 'in_progress' || item.status === 'pending';
  const isFailed = item.status === 'failed';
  const label = stepLabel(item.title, item.status);
  const endMs = item.finishedAt ?? (isInProgress ? now : undefined);
  const elapsed = item.startedAt && endMs && endMs - item.startedAt >= 1000
    ? formatDurationSeconds(endMs - item.startedAt)
    : null;

  return (
    <div className="my-0.5 max-w-[72ch]">
      <button
        type="button"
        onClick={() => expandable && setOpen(val => !val)}
        className={cn(
          'group inline-flex max-w-full items-center gap-1.5 py-0.5 text-left text-xs transition-colors',
          expandable ? 'cursor-pointer' : 'cursor-default',
          isInProgress
            ? 'text-text'
            : isFailed
              ? 'text-rose-400 hover:text-rose-300'
              : 'text-faint hover:text-mutedtext',
        )}
        aria-expanded={expandable ? open : undefined}
      >
        {isInProgress && <Loader2 className="size-3 shrink-0 animate-spin text-accent" />}
        {isFailed && <AlertCircle className="size-3 shrink-0 text-rose-400" />}
        <span className="truncate">{label}</span>
        {elapsed && <span className="shrink-0 tabular-nums text-faint">{elapsed}</span>}
        {expandable && (
          <span className="shrink-0 text-faint/80 transition-colors group-hover:text-mutedtext">
            {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
          </span>
        )}
      </button>

      {open && (
        <div className="mt-1 ml-3 space-y-1.5 rounded-md border border-white/[0.08] bg-black/35 p-2.5">
          <p className="font-mono text-[10.5px] text-faint">{semantic.technicalDetails || item.title}</p>
          {item.detail && (
            <pre className="cw-scroll max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-mutedtext">
              {item.detail}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
