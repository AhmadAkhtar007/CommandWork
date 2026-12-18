import { RefreshCw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { refreshChanges, toggleChanges } from '@/state/actions';
import { useAppState } from '@/state/store';
import { Button } from './ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

type LineKind = 'add' | 'del' | 'hunk' | 'meta' | 'ctx';

function classify(line: string): LineKind {
  if (line.startsWith('@@')) return 'hunk';
  if (line.startsWith('+++') || line.startsWith('---')) return 'meta';
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'del';
  if (/^(diff --git|index |new file|deleted file|similarity index|rename )/.test(line)) return 'meta';
  return 'ctx';
}

const LINE_STYLE: Record<LineKind, string> = {
  add: 'bg-success/10 text-success',
  del: 'bg-danger/10 text-danger',
  hunk: 'text-accent/80 pt-2',
  meta: 'text-faint',
  ctx: 'text-mutedtext',
};

const STATUS_LABELS: Record<string, string> = {
  M: 'Edited',
  A: 'New',
  D: 'Removed',
  R: 'Renamed',
  C: 'Copied',
  '??': 'New',
};

function statusLabel(code: string) {
  return STATUS_LABELS[code] ?? 'Edited';
}

export function ChangesPanel({ embedded = false }: { embedded?: boolean } = {}) {
  const { changes, changesOpen } = useAppState();
  if (!embedded && !changesOpen) return null;

  const files = (changes?.status ?? '').split('\n').filter(Boolean);
  const lines = (changes?.diff ?? '').split('\n').filter((line) => classify(line) !== 'meta' && classify(line) !== 'hunk');
  const added = lines.filter((line) => classify(line) === 'add').length;
  const removed = lines.filter((line) => classify(line) === 'del').length;

  return (
    <aside className={embedded
      ? 'flex min-h-0 flex-1 flex-col bg-transparent'
      : 'z-30 flex w-[440px] shrink-0 flex-col border-l border-border bg-surface max-[1050px]:absolute max-[1050px]:inset-y-0 max-[1050px]:right-0 max-[1050px]:w-[min(94vw,440px)] max-[1050px]:shadow-[-24px_0_60px_rgba(0,0,0,0.6)]'}>
      <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-text">Changes</p>
          <p className="font-mono text-[10.5px] text-faint">
            {files.length === 0 ? 'No edits yet' : files.length + (files.length === 1 ? ' file' : ' files')}
            {added > 0 && <span className="text-success"> +{added}</span>}
            {removed > 0 && <span className="text-danger"> −{removed}</span>}
          </p>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" onClick={() => void refreshChanges()} aria-label="Refresh changes">
              <RefreshCw />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Refresh</TooltipContent>
        </Tooltip>
        {!embedded && (
          <Button variant="ghost" size="icon" onClick={() => void toggleChanges(false)} aria-label="Close changes">
            <X />
          </Button>
        )}
      </div>

      <div className="cw-scroll min-h-0 flex-1 overflow-y-auto">
        {files.length === 0 && lines.join('').trim() === '' && (
          <div className="px-4 py-8 text-center">
            <p className="text-[12.5px] text-mutedtext">No edits yet.</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-faint">
              Files edited in this workspace will appear here.
            </p>
          </div>
        )}

        {files.length > 0 && (
          <ul className="border-b border-border px-2 py-1.5">
            {files.map((entry) => {
              const status = entry.slice(0, 2).trim() || 'M';
              const file = entry.slice(3);
              return (
                <li key={entry} className="flex items-center gap-2 py-0.5">
                  <span className="w-14 shrink-0 rounded bg-white/[0.05] px-1.5 py-0.5 text-center text-[10px] font-medium text-warning">{statusLabel(status)}</span>
                  <span className="truncate font-mono text-[11.5px] text-mutedtext">{file}</span>
                </li>
              );
            })}
          </ul>
        )}

        {lines.length > 0 && lines.join('').trim() !== '' && (
          <pre className="px-0 py-2 font-mono text-[11.5px] leading-[1.65]">
            {lines.map((line, index) => (
              <div
                key={index}
                className={cn('whitespace-pre-wrap break-words px-3', LINE_STYLE[classify(line)])}
              >
                {line || ' '}
              </div>
            ))}
          </pre>
        )}
      </div>
    </aside>
  );
}
