import type { FormEvent } from 'react';
import { FileCode, Folder, GitCompareArrows, Globe, MessageSquareDashed, Search } from 'lucide-react';
import { reusePrompt } from '@/lib/chat-draft';
import { KINDS } from '@/lib/make';
import { getFileCategory, type Entry } from './panel-layout';

/** The panel's new-tab screen: search files or a URL, this chat's outputs, starters, and the other panels. */
export function StartScreen({ query, onQueryChange, onSubmit, matches, deliverables, changeCount, onOpenFile, onOpenUrl, onOpenKind }: {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  matches: Entry[];
  deliverables: Entry[];
  changeCount: number;
  onOpenFile: (item: Entry) => void;
  onOpenUrl: (url: string) => void;
  onOpenKind: (kind: 'browser' | 'files' | 'sidechat' | 'changes') => void;
}) {
  const trimmed = query.trim();
  return (
    <div className="cw-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
      <form onSubmit={onSubmit}>
        <div className="flex h-8 items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.02] px-3 transition-colors focus-within:border-accent/70">
          <Search className="size-3.5 shrink-0 text-faint" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={e => onQueryChange(e.target.value)}
            placeholder="Search files or enter a URL"
            aria-label="Search files or enter a URL"
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-text outline-none placeholder:text-faint"
          />
        </div>
      </form>

      {trimmed ? (
        <div className="mt-3 space-y-0.5">
          {matches.map(item => (
            <button
              key={item.path}
              type="button"
              onClick={() => onOpenFile(item)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-white/[0.05]"
            >
              {item.directory ? <Folder className="size-3.5 shrink-0 text-mutedtext" /> : <FileCode className="size-3.5 shrink-0 text-mutedtext" />}
              <span className="truncate text-text">{item.name}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => onOpenUrl(trimmed)}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-mutedtext transition-colors hover:bg-white/[0.05] hover:text-text"
          >
            <Globe className="size-3.5 shrink-0" />
            <span className="truncate">Open “{trimmed}” in the browser</span>
          </button>
        </div>
      ) : (
        <div className="mx-auto my-auto flex w-full max-w-sm flex-col gap-6 py-6">
          {deliverables.length > 0 && (
            <section aria-label="Outputs">
              <p className="mb-1.5 px-1 text-[11px] font-medium text-faint">Outputs</p>
              <div className="space-y-0.5">
                {deliverables.slice(0, 6).map(item => {
                  const category = getFileCategory(item.name);
                  const Icon = category.icon;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => onOpenFile(item)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.05]"
                    >
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-white/[0.05] text-mutedtext"><Icon className="size-3.5" /></span>
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-text">{item.name}</span>
                      <span className="shrink-0 text-[11px] text-faint">{category.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section aria-label="Make something new">
            <p className="mb-1.5 px-1 text-[11px] font-medium text-faint">Make something new</p>
            <div className="grid grid-cols-2 gap-1.5">
              {KINDS.map(({ kind: label, icon: Icon, color, prompt }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => reusePrompt(prompt, [], [])}
                  className="flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2.5 text-left text-[13px] text-mutedtext transition-colors hover:bg-white/[0.05] hover:text-text"
                >
                  <Icon className={`size-4 shrink-0 ${color}`} />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          </section>

          <section aria-label="Open">
            <p className="mb-1.5 px-1 text-[11px] font-medium text-faint">Open</p>
            <div className="flex flex-wrap gap-1.5">
              {([
                ['browser', 'Browser', Globe],
                ['files', 'Files', Folder],
                ['sidechat', 'Side question', MessageSquareDashed],
                ...(changeCount > 0 ? [['changes', 'Changes', GitCompareArrows]] as const : []),
              ] as const).map(([kind, label, Icon]) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onOpenKind(kind)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] px-3 py-1 text-[12px] text-mutedtext transition-colors hover:bg-white/[0.05] hover:text-text"
                >
                  <Icon className="size-3.5 shrink-0" />
                  <span>{label}</span>
                  {kind === 'changes' && <span className="font-mono text-[10.5px] text-faint">{changeCount}</span>}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
