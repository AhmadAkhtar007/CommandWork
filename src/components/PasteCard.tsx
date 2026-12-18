import { X } from 'lucide-react';
import { setState } from '@/state/store';

/** A long paste as a small card, like a dropped document: its opening words and a PASTED tag. Click opens it in the panel. */
export function PasteCard({ text, onRemove }: { text: string; onRemove?: () => void }) {
  const preview = text.trim().replace(/\s+/g, ' ').slice(0, 90);
  return (
    <div className="group/paste relative w-36 shrink-0">
      <button type="button" onClick={() => setState({ workspaceOpen: true, pastedText: text })}
        title="Open pasted content"
        className="flex h-[92px] w-full flex-col justify-between rounded-lg border border-border bg-white/[0.03] p-2 text-left transition-colors hover:border-border-strong">
        <span className="line-clamp-3 text-[11px] leading-snug text-mutedtext">{preview}</span>
        <span className="w-fit rounded border border-border px-1 text-[9.5px] font-medium tracking-wide text-faint">PASTED</span>
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label="Remove pasted content" title="Remove"
          className="absolute -right-1.5 -top-1.5 hidden size-5 items-center justify-center rounded-full border border-border bg-raised text-mutedtext hover:text-text group-hover/paste:flex">
          <X className="size-3" />
        </button>
      )}
    </div>
  );
}
