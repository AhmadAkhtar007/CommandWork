import { Check, ChevronDown, Folder, FolderPlus, Lightbulb, Settings, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isNative, pickFolder, request } from '@/lib/bridge';
import type { WorkspaceProject } from '@/lib/types';
import { basename, errorMessage } from '@/lib/utils';
import { connect, refreshOverview } from '@/state/actions';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

type MemoryScope = 'default' | 'project-only';

export function ProjectModal({
  mode,
  project,
  close,
  onCreated,
}: {
  mode: 'create' | 'settings';
  project?: WorkspaceProject;
  close: () => void;
  onCreated?: (created: WorkspaceProject) => void;
}) {
  const [view, setView] = useState<'main' | 'advanced'>('main');
  const [name, setName] = useState(() => project?.name ?? '');
  const [folders, setFolders] = useState<string[]>(() =>
    project ? (project.folders?.length ? project.folders : [project.path]) : [],
  );
  const [memoryScope, setMemoryScope] = useState<MemoryScope>(() => project?.memoryScope ?? 'default');
  const [memoryShared, setMemoryShared] = useState(() => project?.memoryShared !== false);
  const [instructions, setInstructions] = useState('');
  const [instructionsLoaded, setInstructionsLoaded] = useState(mode === 'create');
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (mode !== 'settings' || !project?.path || !isNative || instructionsLoaded) return;
    let active = true;
    void window.commandwork!.files({ action: 'read', projectPath: project.path, file: 'AGENTS.md' })
      .then(res => {
        const result = res as { type: string; content: string };
        if (active && result.type === 'markdown') setInstructions(result.content);
      })
      .catch(() => {})
      .finally(() => { if (active) setInstructionsLoaded(true); });
    return () => { active = false; };
  }, [mode, project?.path, instructionsLoaded]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (view === 'advanced') setView('main');
        else close();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, close]);

  async function addFolder() {
    if (!isNative) return;
    try {
      const picked = await pickFolder?.();
      if (!picked) return;
      setFolders(prev => prev.some(p => p.toLowerCase() === picked.toLowerCase()) ? prev : [...prev, picked]);
      if (mode === 'create' && !name.trim()) {
        setName(basename(picked));
      }
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }

  function removeFolder(target: string) {
    if (mode === 'settings' && folders.length <= 1) return;
    setFolders(prev => prev.filter(item => item !== target));
  }

  async function submit() {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError('');
    try {
      if (mode === 'create') {
        const result = await request<{ path: string; project: WorkspaceProject }>('project:createFolder', {
          name: trimmed,
          folders,
          memoryScope,
          memoryShared,
          instructions: instructions.trim() ? instructions : undefined,
        });
        await refreshOverview();
        await connect(result.path);
        onCreated?.(result.project);
        close();
      } else if (project?.id) {
        const result = await request<{ project: WorkspaceProject }>('project:updateSettings', {
          id: project.id,
          name: trimmed,
          folders,
          memoryScope,
          memoryShared,
          ...(instructionsLoaded ? { instructions } : {}),
        });
        await refreshOverview();
        onCreated?.(result.project);
        close();
      }
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  const remainingChars = Math.max(0, 8000 - instructions.length);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onMouseDown={e => { if (e.target === e.currentTarget) close(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={view === 'advanced' ? 'Advanced settings' : mode === 'create' ? 'Create project' : 'Project settings'}
        className="w-full max-w-[496px] overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0B0B] text-text shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
          <h2 className="text-[15px] font-semibold tracking-tight text-text">
            {view === 'advanced' ? 'Advanced settings' : mode === 'create' ? 'Create project' : 'Project settings'}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close modal"
            className="rounded-md p-1 text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
          >
            <X className="size-4" />
          </button>
        </div>

        {view === 'main' ? (
          <div className="space-y-4 p-5">
            {/* Project name */}
            <div>
              <label htmlFor="cw-project-name" className="mb-1.5 block text-[12.5px] font-medium text-text">
                Project name
              </label>
              <div className="flex items-center overflow-hidden rounded-[10px] border border-white/[0.1] bg-surface transition-colors focus-within:border-accent">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center border-r border-white/[0.07] text-mutedtext">
                  <Folder className="size-4" />
                </span>
                <input
                  id="cw-project-name"
                  autoFocus
                  maxLength={100}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Q4 Board Deck"
                  className="h-10 min-w-0 flex-1 bg-transparent px-3 text-[13px] text-text outline-none placeholder:text-faint"
                />
              </div>
            </div>

            {/* Source folders */}
            <div>
              <p className="mb-1.5 text-[12.5px] font-medium text-text">Source folders</p>
              {folders.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2.5 rounded-[10px] border border-white/[0.08] bg-surface px-4 py-5 text-center">
                  <p className="text-[12.5px] text-mutedtext">Attach a local folder to this project</p>
                  {isNative && (
                    <button
                      type="button"
                      onClick={() => void addFolder()}
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-text transition-colors hover:bg-white/[0.08]"
                    >
                      <FolderPlus className="size-3.5" />
                      <span>Add folder</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] overflow-hidden rounded-[10px] border border-white/[0.08] bg-surface">
                  {folders.map((dir, index) => (
                    <div key={dir} className="flex items-center gap-2.5 px-3 py-2.5">
                      <Folder className="size-4 shrink-0 text-mutedtext" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-text">{basename(dir)}</p>
                        <p className="truncate font-mono text-[11px] text-faint" title={dir}>{dir}</p>
                      </div>
                      {index === 0 && (
                        <span className="shrink-0 rounded border border-accent/30 bg-accent/15 px-2 py-0.5 text-[10.5px] font-medium text-accent">
                          Primary
                        </span>
                      )}
                      {(mode === 'create' || folders.length > 1) && (
                        <button
                          type="button"
                          onClick={() => removeFolder(dir)}
                          aria-label={`Remove ${basename(dir)}`}
                          className="rounded p-1 text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {isNative && (
                    <button
                      type="button"
                      onClick={() => void addFolder()}
                      className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13px] text-mutedtext transition-colors hover:bg-white/[0.04] hover:text-text"
                    >
                      <FolderPlus className="size-4 shrink-0" />
                      <span>Add folder</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Info callout in Create mode */}
            {mode === 'create' && (
              <div className="flex items-start gap-3 rounded-[10px] border border-white/[0.07] bg-surface px-3.5 py-3">
                <Lightbulb className="mt-0.5 size-4 shrink-0 text-accent" />
                <p className="text-[12px] leading-relaxed text-mutedtext">
                  Projects keep chats, source folders, <span className="font-mono text-text/80">AGENTS.md</span> instructions, and taste rules scoped to one workspace.
                </p>
              </div>
            )}

            {error && <p role="alert" className="text-xs text-danger">{error}</p>}

            {/* Footer */}
            <div className="flex items-center justify-between pt-1">
              {mode === 'create' ? (
                <Popover open={memoryOpen} onOpenChange={setMemoryOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/[0.1] bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:bg-white/[0.06]"
                    >
                      <span>{memoryScope === 'default' ? 'Shared + Project taste' : 'Project-only taste'}</span>
                      <ChevronDown className="size-3.5 text-mutedtext" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-72 p-1.5">
                    <button
                      type="button"
                      onClick={() => { setMemoryScope('default'); setMemoryOpen(false); }}
                      className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-text">Shared + Project taste</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-mutedtext">
                          Applies your global taste profile alongside this project&apos;s rules.
                        </p>
                      </div>
                      {memoryScope === 'default' && <Check className="mt-0.5 size-3.5 shrink-0 text-accent" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMemoryScope('project-only'); setMemoryOpen(false); }}
                      className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-text">Project-only taste</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-mutedtext">
                          Isolates taste and instructions strictly to this project.
                        </p>
                      </div>
                      {memoryScope === 'project-only' && <Check className="mt-0.5 size-3.5 shrink-0 text-accent" />}
                    </button>
                  </PopoverContent>
                </Popover>
              ) : (
                <button
                  type="button"
                  onClick={() => setView('advanced')}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/[0.1] bg-surface px-3.5 py-1.5 text-xs font-medium text-text transition-colors hover:bg-white/[0.06]"
                >
                  <Settings className="size-3.5 text-mutedtext" />
                  <span>Advanced</span>
                </button>
              )}

              <button
                type="button"
                disabled={saving || !name.trim()}
                onClick={() => void submit()}
                className="rounded-[10px] bg-accent px-4 py-1.5 text-xs font-medium text-[#0A0A0A] transition-opacity hover:opacity-90 disabled:opacity-35"
              >
                {saving ? (mode === 'create' ? 'Creating…' : 'Saving…') : (mode === 'create' ? 'Create project' : 'Save')}
              </button>
            </div>
          </div>
        ) : (
          /* Advanced Settings Sub-View */
          <div className="space-y-4 p-5">
            <div>
              <label htmlFor="cw-project-instructions" className="mb-1.5 block text-[12.5px] font-medium text-text">
                Project instructions <span className="font-mono text-[11px] text-faint">(AGENTS.md)</span>
              </label>
              <textarea
                id="cw-project-instructions"
                rows={5}
                maxLength={8000}
                value={instructions}
                onChange={e => setInstructions(e.target.value)}
                placeholder={'e.g. "Write executive briefs in active voice. Place final spreadsheets in /deliverables."'}
                className="cw-scroll w-full resize-none rounded-[10px] border border-white/[0.1] bg-surface p-3 text-[13px] leading-relaxed text-text outline-none placeholder:text-faint focus:border-accent"
              />
              <p className="mt-1 font-mono text-[11px] text-faint">{remainingChars.toLocaleString()}/8,000 left</p>
            </div>

            <div>
              <p className="text-[12.5px] font-medium text-text">Taste isolation</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-mutedtext">
                Choose whether this project inherits your global taste profile or stays self-contained.
              </p>
              <div className="mt-2 inline-flex rounded-[10px] border border-white/[0.08] bg-surface p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMemoryScope('default')}
                  className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                    memoryScope === 'default' ? 'bg-white/[0.1] text-text' : 'text-mutedtext hover:text-text'
                  }`}
                >
                  Shared + Project
                </button>
                <button
                  type="button"
                  onClick={() => setMemoryScope('project-only')}
                  className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                    memoryScope === 'project-only' ? 'bg-white/[0.1] text-text' : 'text-mutedtext hover:text-text'
                  }`}
                >
                  Project-only
                </button>
              </div>
            </div>

            <div>
              <p className="text-[12.5px] font-medium text-text">Memory isolation</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-mutedtext">
                Choose whether chats here also see what the assistant remembers about you and your other work.
              </p>
              <div className="mt-2 inline-flex rounded-[10px] border border-white/[0.08] bg-surface p-0.5 text-xs">
                {([[true, 'Shared + Project'], [false, 'Project-only']] as const).map(([value, label]) => (
                  <button key={label} type="button" onClick={() => setMemoryShared(value)}
                    className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${memoryShared === value ? 'bg-white/[0.1] text-text' : 'text-mutedtext hover:text-text'}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setView('main')}
                className="rounded-[10px] border border-white/[0.1] bg-surface px-4 py-1.5 text-xs font-medium text-text transition-colors hover:bg-white/[0.06]"
              >
                Back
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
