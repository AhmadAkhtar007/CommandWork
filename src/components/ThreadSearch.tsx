import { Archive, ArchiveRestore, ArrowLeft, CornerDownLeft, Link2, MessageSquare, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { basename, chatTitle, cn, errorMessage, relativeAge } from '@/lib/utils';
import { request } from '@/lib/bridge';
import type { ConversationExcerpt, WorkspaceThread } from '@/lib/types';
import { currentThreadKey, openWorkspaceThread } from '@/state/actions';
import { getState, setState, useAppState } from '@/state/store';

const threadTitle = (thread: WorkspaceThread) => chatTitle(thread);


export function ThreadSearch({ close, onSelect, initialArchived = false }: { close: () => void; onSelect?: () => void; initialArchived?: boolean }) {
  const state = useAppState();
  const { cwd, sessions, overview } = state;
  const destination = currentThreadKey(state);
  const [error, setError] = useState('');
  const [source, setSource] = useState<WorkspaceThread>();
  const [excerpts, setExcerpts] = useState<ConversationExcerpt[]>([]);
  const [checked, setChecked] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [archived, setArchived] = useState(initialArchived);
  const [busy, setBusy] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  async function reference(thread: WorkspaceThread) {
    setBusy(true);
    setError('');
    try {
      const messages = await request<ConversationExcerpt[]>('referenceThread', { cwd: thread.projectPath, sessionId: thread.id });
      if (!messages.length) { setError('This conversation has no available text excerpts.'); return; }
      setExcerpts(messages);
      setChecked([]);
      setSource(thread);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function attach() {
    if (!source || !checked.length || currentThreadKey(getState()) !== destination) return;
    const reference = { id: source.id, title: threadTitle(source), excerpts: excerpts.filter((_item, index) => checked.includes(index)) };
    setState(current => ({
      references: {
        ...current.references,
        [destination]: [...(current.references[destination] ?? []).filter(item => item.id !== source.id), reference],
      },
    }));
    close();
  }

  const projectNames = useMemo(
    () => new Map(overview?.projects.map(project => [project.path, project.name])),
    [overview?.projects],
  );

  const { threads, activeCount, archivedCount } = useMemo(() => {
    const records = new Map((overview?.threads ?? []).map(thread => [JSON.stringify([thread.projectPath, thread.id]), thread]));
    for (const session of sessions) {
      const key = JSON.stringify([session.cwd || cwd || '', session.sessionId]);
      const saved = records.get(key);
      records.set(key, {
        ...saved,
        id: session.sessionId,
        title: saved?.customTitle ? saved.title : session.title ?? saved?.title ?? '',
        projectPath: session.cwd || cwd || '',
        updatedAt: Date.parse(session.updatedAt ?? '') || saved?.updatedAt,
      });
    }
    const missingPaths = new Set(overview?.projects.filter(project => project.missing).map(project => project.path));
    const all = [...records.values()].filter(t => Boolean(t.projectPath) && !missingPaths.has(t.projectPath));
    const activeTotal = all.filter(t => !t.archived).length;
    const archivedTotal = all.filter(t => Boolean(t.archived)).length;

    const normalized = query.toLowerCase().trim().replace(/\s+/g, ' ');
    const words = normalized ? normalized.split(' ') : [];
    const filtered = all.flatMap(thread => {
      if (Boolean(thread.archived) !== archived) return [];
      const title = threadTitle(thread).toLowerCase();
      const project = (projectNames.get(thread.projectPath) ?? basename(thread.projectPath)).toLowerCase();
      const haystack = [title, project, thread.projectPath.toLowerCase()];
      if (words.length && !words.every(word => haystack.some(field => field.includes(word)))) return [];
      const score = !normalized ? 0 : title === normalized ? 5 : title.startsWith(normalized) ? 4
        : project === normalized ? 3 : title.includes(normalized) ? 2
        : words.every(word => title.includes(word)) ? 1 : 0;
      return [{ thread, score }];
    }).sort((a, b) => b.score - a.score || (b.thread.updatedAt ?? 0) - (a.thread.updatedAt ?? 0))
      .slice(0, 40).map(({ thread }) => thread);

    return { threads: filtered, activeCount: activeTotal, archivedCount: archivedTotal };
  }, [cwd, sessions, overview, projectNames, query, archived]);

  // Any change to the results puts the highlight back on the first one.
  const resultsKey = `${query}|${archived}|${threads.length}`;
  const [shownResults, setShownResults] = useState(resultsKey);
  if (shownResults !== resultsKey) {
    setShownResults(resultsKey);
    setActiveIndex(0);
  }

  async function toggleArchive(thread: WorkspaceThread) {
    setBusy(true);
    setError('');
    try {
      const { threads } = await request<{ threads: WorkspaceThread[] }>('thread:setArchived', {
        projectPath: thread.projectPath, sessionId: thread.id, archived: !thread.archived,
      });
      setState(current => current.overview ? { overview: { ...current.overview, threads } } : {});
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function select(thread: WorkspaceThread) {
    setBusy(true);
    try {
      close();
      onSelect?.();
      await openWorkspaceThread(thread.projectPath, thread.id, threadTitle(thread));
    } finally {
      setBusy(false);
    }
  }

  const clampedIndex = Math.min(activeIndex, Math.max(0, threads.length - 1));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-black/70 px-4 pt-[11vh] backdrop-blur-sm"
      onMouseDown={event => { if (event.currentTarget === event.target && !busy) close(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Find conversation"
        className="flex h-fit w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-[#111114]/95 text-text shadow-[0_24px_80px_rgba(0,0,0,0.75)] ring-1 ring-white/[0.04]"
        onKeyDown={event => {
          if (event.key === 'Escape' && !busy) {
            if (source) setSource(undefined);
            else close();
          }
        }}
      >
        {error && (
          <p role="alert" className="border-b border-danger/20 bg-danger/10 px-4 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        {source ? (
          <>
            <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSource(undefined)}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-mutedtext transition-colors hover:bg-white/[0.07] hover:text-text"
                  aria-label="Back to search"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <div className="min-w-0">
                  <h2 className="truncate text-[13px] font-medium text-text">Attach excerpts</h2>
                  <p className="truncate text-[11px] text-faint">{threadTitle(source)}</p>
                </div>
              </div>
              <span className="shrink-0 text-[11px] text-mutedtext tabular-nums">
                {checked.length} selected
              </span>
            </div>

            <div className="cw-scroll max-h-[48vh] divide-y divide-white/[0.05] overflow-y-auto p-2">
              {excerpts.map((excerpt, index) => (
                <label
                  key={index}
                  className="flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 text-xs transition-colors hover:bg-white/[0.04]"
                >
                  <input
                    type="checkbox"
                    checked={checked.includes(index)}
                    onChange={event => setChecked(current => event.target.checked ? [...current, index] : current.filter(item => item !== index))}
                    className="mt-0.5 size-3.5 shrink-0 accent-accent"
                  />
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words leading-relaxed text-mutedtext">
                    <span className={cn(
                      'mr-2 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide',
                      excerpt.role.toLowerCase() === 'user' ? 'bg-accent-soft text-accent' : 'bg-white/[0.06] text-text',
                    )}>
                      {excerpt.role}
                    </span>
                    {excerpt.text}
                  </span>
                </label>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-white/[0.07] bg-white/[0.02] px-4 py-2.5">
              <button
                type="button"
                onClick={() => setSource(undefined)}
                className="rounded-lg px-3 py-1.5 text-xs text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!checked.length}
                onClick={attach}
                className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-[#0b0b0e] transition-opacity hover:opacity-90 disabled:opacity-35"
              >
                Attach selected{checked.length ? ` (${checked.length})` : ''}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Search Input */}
            <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-4 py-3">
              <Search className="size-4 shrink-0 text-mutedtext" aria-hidden="true" />
              <input
                autoFocus
                aria-label="Search titles and projects"
                placeholder="Search conversations by title or project…"
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-text placeholder:text-faint outline-none"
                value={query}
                onChange={event => setQuery(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'ArrowDown' && threads.length) {
                    event.preventDefault();
                    setActiveIndex(i => (i + 1) % threads.length);
                  } else if (event.key === 'ArrowUp' && threads.length) {
                    event.preventDefault();
                    setActiveIndex(i => (i - 1 + threads.length) % threads.length);
                  } else if (event.key === 'Enter' && !busy && !state.running && threads[clampedIndex]) {
                    event.preventDefault();
                    void select(threads[clampedIndex]);
                  }
                }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="rounded p-1 text-faint transition-colors hover:bg-white/[0.08] hover:text-text"
                >
                  <X className="size-3.5" />
                </button>
              )}
              <kbd className="hidden sm:inline-flex items-center rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-faint">
                Esc
              </kbd>
            </div>

            {/* Active / Archived Segmented Bar */}
            <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.015] px-3 py-2">
              <div className="inline-flex items-center gap-1 rounded-lg bg-black/30 p-0.5 ring-1 ring-white/[0.05]">
                {[
                  { value: false, label: 'Active', count: activeCount },
                  { value: true, label: 'Archived', count: archivedCount },
                ].map(tab => (
                  <button
                    key={String(tab.value)}
                    type="button"
                    aria-pressed={archived === tab.value}
                    disabled={busy}
                    onClick={() => { setArchived(tab.value); setError(''); }}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                      archived === tab.value
                        ? 'bg-white/[0.1] text-text shadow-sm'
                        : 'text-mutedtext hover:text-text',
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className="tabular-nums text-[10.5px] text-faint">{tab.count}</span>
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-faint tabular-nums">
                {threads.length} {threads.length === 1 ? 'result' : 'results'}
              </span>
            </div>

            {/* Results */}
            <div className="cw-scroll max-h-[46vh] space-y-0.5 overflow-y-auto p-2">
              {threads.map((thread, index) => {
                const isSelected = index === clampedIndex;
                const projectLabel = projectNames.get(thread.projectPath) ?? basename(thread.projectPath);
                const age = relativeAge(thread.updatedAt);
                const canAttach = Boolean(state.sessionId && thread.id !== state.sessionId);
                const disableArchive = busy || (state.running && thread.id === state.sessionId && thread.projectPath === cwd);

                return (
                  <div
                    key={JSON.stringify([thread.projectPath, thread.id])}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={cn(
                      'group/row flex items-center gap-2 rounded-xl px-2.5 py-2 transition-colors',
                      isSelected ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]',
                    )}
                  >
                    <button
                      type="button"
                      disabled={busy || state.running}
                      onClick={() => void select(thread)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left outline-none"
                    >
                      {thread.archived ? (
                        <Archive className="size-3.5 shrink-0 text-faint" aria-hidden="true" />
                      ) : (
                        <MessageSquare
                          className={cn('size-3.5 shrink-0', isSelected ? 'text-accent' : 'text-faint')}
                          aria-hidden="true"
                        />
                      )}
                      <span className="min-w-0 truncate text-[13px] font-medium text-text">
                        {threadTitle(thread)}
                      </span>
                      <span className="shrink-0 rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10.5px] text-mutedtext">
                        {projectLabel}
                      </span>
                    </button>

                    {/* Age at rest; quick actions on hover/selection */}
                    <div className="flex shrink-0 items-center gap-1">
                      {age && (
                        <span className="pr-1 text-[11px] tabular-nums text-faint group-hover/row:hidden">
                          {age}
                        </span>
                      )}
                      {canAttach && (
                        <button
                          type="button"
                          disabled={busy}
                          title="Attach excerpts to current chat"
                          onClick={() => void reference(thread)}
                          className="hidden items-center gap-1 rounded-md px-2 py-1 text-[11px] text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text group-hover/row:inline-flex"
                        >
                          <Link2 className="size-3" />
                          <span>Attach</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={disableArchive}
                        title={thread.archived ? 'Restore conversation' : 'Archive conversation'}
                        onClick={() => void toggleArchive(thread)}
                        className="hidden items-center gap-1 rounded-md px-2 py-1 text-[11px] text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text disabled:opacity-40 group-hover/row:inline-flex"
                      >
                        {thread.archived ? <ArchiveRestore className="size-3" /> : <Archive className="size-3" />}
                        <span>{thread.archived ? 'Restore' : 'Archive'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              {busy && (
                <p role="status" className="px-3 py-2.5 text-xs text-mutedtext">
                  Opening conversation…
                </p>
              )}
              {!busy && !threads.length && (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Search className="mb-2 size-5 text-faint/60" aria-hidden="true" />
                  <p className="text-xs font-medium text-mutedtext">
                    {archived ? 'No archived conversations' : 'No matching conversations'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-faint">
                    {query ? 'Try a different title or project name.' : 'Conversations you start will appear here.'}
                  </p>
                </div>
              )}
            </div>

            {/* Footer Hints */}
            <div className="hidden sm:flex items-center justify-between border-t border-white/[0.06] bg-white/[0.015] px-4 py-2 text-[11px] text-faint">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-white/[0.08] bg-white/[0.04] px-1 py-0.2 font-mono text-[10px]">↑↓</kbd>
                  <span>Navigate</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="inline-flex items-center rounded border border-white/[0.08] bg-white/[0.04] px-1 py-0.5 font-mono text-[10px]"><CornerDownLeft className="size-2.5" /></kbd>
                  <span>Open</span>
                </span>
              </div>
              <span>Hover row to attach or {archived ? 'restore' : 'archive'}</span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
