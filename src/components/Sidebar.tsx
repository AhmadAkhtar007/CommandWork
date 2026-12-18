import { MoreHorizontal } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import {
  Folder,
  FolderOpen,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Pin,
  Pencil,
  Archive,
  LoaderCircle,
  ShieldAlert,
  Trash2,
  UserRound,
} from 'lucide-react';

import { useState } from 'react';
import { isNative, pickFolder, request } from '@/lib/bridge';
import { basename, chatTitle, cn, displayThreadTitle, errorMessage, relativeAge } from '@/lib/utils';
import { connect, getRecentProjects, newSession, openWorkspaceThread, toggleSidebar, refreshOverview, removeProject } from '@/state/actions';
import { chatRunning, chatNeedsApproval, chatUnread, useAppState } from '@/state/store';
import { Button } from './ui/button';
import { ProjectModal } from './ProjectModal';
import type { Project } from './ProjectOverview';
import type { WorkspaceProject } from '@/lib/types';
import { ErrorCard } from './ErrorCard';
import { UndoToast } from './UndoToast';
import { deleteChat } from '@/state/chat-delete';

const PENDING = "pending:new-chat";

export function Sidebar({ openSearch, openSettings, projectPath, openProject, leaveProject }: {
  openSearch: (archived?: boolean) => void;
  openSettings: () => void;
  projectPath?: string;
  openProject: (project: Project) => void;
  leaveProject: () => void;
}) {
  const { cwd, sessionId, sessions, items, phase, overview, defaultCwd, openingChat, newDraft } = useAppState();
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});

  const [pins, setPins] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem('cw_thread_pins') ?? '[]');
      return Array.isArray(saved) ? saved.filter((value): value is string => typeof value === 'string') : [];
    } catch {
      return [];
    }
  });
  const pinKey = (project: string, thread: string) => JSON.stringify([project, thread]);
  function togglePin(key: string) {
    const next = pins.includes(key) ? pins.filter(pin => pin !== key) : [...pins, key];
    try {
      localStorage.setItem('cw_thread_pins', JSON.stringify(next));
    } catch {
      // Keep pins usable for the current window.
    }
    setPins(next);
  }

  function norm(p?: string | null) {
    return p ? p.toLowerCase().replace(/\\/g, '/') : '';
  }

  const [menu, setMenu] = useState('');
  const [projectMenu, setProjectMenu] = useState('');
  const [projectRename, setProjectRename] = useState<{ id: string; name: string }>();
  const [rename, setRename] = useState<{ key: string; title: string }>();
  const [renaming, setRenaming] = useState(false);
  const [archiveError, setArchiveError] = useState('');
  async function archive(projectPath: string, sessionId: string) {
    try {
      await request('thread:setArchived', { projectPath, sessionId, archived: true });
      await refreshOverview();
      setMenu('');
      setArchiveError('');
    } catch (error) { setArchiveError(errorMessage(error)); }
  }
  async function saveProjectName(id: string, name: string) {
    setRenaming(true);
    try {
      await request('project:rename', { id, name });
      await refreshOverview();
      setProjectMenu('');
      setProjectRename(undefined);
      setArchiveError('');
    } catch (error) { setArchiveError(errorMessage(error)); }
    finally { setRenaming(false); }
  }
  async function relinkProjectFolder(id: string, oldPath: string) {
    const folder = await pickFolder?.();
    if (!folder) return;
    try {
      await request('project:relink', { id, path: folder });
      try {
        const recent = getRecentProjects().filter(p => norm(p) !== norm(oldPath));
        localStorage.setItem('commandwork_recent_projects', JSON.stringify(recent));
      } catch { /* ignore */ }
      if (norm(cwd) === norm(oldPath)) {
        await connect(folder);
      }
      await refreshOverview();
      setProjectMenu('');
      setArchiveError('');
    } catch (error) { setArchiveError(errorMessage(error)); }
  }
  async function removeProjectEntry(id: string, path: string) {
    try {
      if (norm(projectPath) === norm(path)) leaveProject();
      await removeProject(id, path);
      setProjectMenu('');
      setArchiveError('');
    } catch (error) { setArchiveError(errorMessage(error)); }
  }
  async function saveTitle(projectPath: string, sessionId: string, title: string) {
    setRenaming(true);
    try {
      await request('thread:rename', { projectPath, sessionId, title });
      await refreshOverview();
      setMenu('');
      setRename(undefined);
      setArchiveError('');
    } catch (error) { setArchiveError(errorMessage(error)); }
    finally { setRenaming(false); }
  }
  function removeThread(targetProjectPath: string, threadId: string) {
    setMenu('');
    setArchiveError('');
    deleteChat(targetProjectPath, threadId, error => {
      if (error) setArchiveError(error);
      else setPins(current => current.filter(pin => pin !== pinKey(targetProjectPath, threadId)));
    });
  }
  const currentPathNorm = norm(cwd);
  const currentProjectName = cwd === defaultCwd ? 'Chats' : cwd ? basename(cwd) : 'Chats';

  // Build the list of real projects from overview + current cwd
  const allProjects: { id?: string; name: string; path: string; missing?: boolean }[] = [...(overview?.projects || [])].filter(p=>norm(p.path)!==norm(defaultCwd));
  for (const recent of getRecentProjects()) {
    if (norm(recent) !== norm(defaultCwd) && !allProjects.some(project => norm(project.path) === norm(recent))) {
      allProjects.push({ name: basename(recent), path: recent });
    }
  }
  if(defaultCwd)allProjects.unshift({name:'Chats',path:defaultCwd});
  if (cwd && !allProjects.some((p) => norm(p.path) === currentPathNorm)) {
    allProjects.unshift({
      name: currentProjectName,
      path: cwd,
    });
  }
  if (allProjects.length === 0) {
    allProjects.push({
      name: currentProjectName,
      path: cwd || '',
    });
  }

  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [settingsProject, setSettingsProject] = useState<WorkspaceProject | null>(null);

  function toggleProject(name: string, nextCollapsed?: boolean) {
    setCollapsedProjects((prev) => ({ ...prev, [name]: nextCollapsed ?? !prev[name] }));
  }

  const visibleProjects = allProjects.filter(project =>
    Boolean(project.path) && !project.missing && norm(project.path) !== norm(defaultCwd) && (
      norm(project.path) === currentPathNorm ||
      !['commandcode', 'demo-repo'].includes(project.name.toLowerCase()) ||
      overview?.threads.some(thread => !thread.archived && norm(thread.projectPath) === norm(project.path))
    ));
  const chatsEntry = allProjects.find(project => norm(project.path) === norm(defaultCwd)) ?? (defaultCwd ? { name: 'Chats', path: defaultCwd } : undefined);
  const orderedEntries = [...visibleProjects, ...(chatsEntry ? [chatsEntry] : [])];
  const projectsHeading = <div className="mb-1 flex h-8 items-center justify-between px-2">
    <h2 className="text-[11px] font-medium text-mutedtext">Projects</h2>
    {isNative && (
      <Button variant="ghost" size="icon" className="size-7" disabled={phase === 'connecting'}
        onClick={() => setNewProjectOpen(true)} aria-label="New project" title="New project">
        <Plus className="size-4" />
      </Button>
    )}
  </div>;

  return (
    <aside className="z-30 flex w-full h-full shrink-0 flex-col border-r border-white/[0.07] bg-surface text-[13px] select-none max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:w-[280px] max-md:shadow-2xl">
      {/* Top Header */}
      <div className="flex h-[52px] shrink-0 items-center gap-2 px-3 [-webkit-app-region:drag]">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => toggleSidebar(false)}
          className="size-7 text-mutedtext hover:text-text [-webkit-app-region:no-drag]"
          aria-label="Toggle sidebar"
        >
          <PanelLeft className="size-4" />
        </Button>
        <img src={import.meta.env.BASE_URL + 'wordmark.svg'} alt="CommandWork" className="ml-auto w-[88px] min-w-0 shrink object-contain opacity-75" />
      </div>

      {/* Primary Actions */}
      <div className="px-2.5 pb-1.5 pt-1">
        <button
          type="button"
          onClick={() => { leaveProject(); void newSession(); }}
          disabled={phase !== 'connected' && phase !== 'connecting'}
          className="flex w-full items-center gap-2 rounded-lg border border-border bg-white/[0.03] px-2.5 py-1.5 text-left text-[13px] font-medium text-text transition-colors hover:border-border-strong hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
        >
          <Plus className="size-3.5 text-mutedtext" />
          <span>New Chat</span>
        </button>
      </div>

      <nav aria-label="Conversations" className="mx-2 mb-2 space-y-0.5">
        <button type="button" onClick={() => openSearch()} className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] text-mutedtext transition-colors hover:bg-white/5 hover:text-text">
          <Search className="size-3.5" /> Search <kbd className="ml-auto font-mono text-[10px] text-faint">Ctrl+K</kbd>
        </button>
      </nav>

      {/* Project & Thread Tree */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-2 scrollbar-none space-y-3">
        {projectsHeading}
        {visibleProjects.length === 0 && (
          <p className="px-3 py-1 text-[11.5px] text-faint">No projects yet</p>
        )}
        {orderedEntries.map((project) => {
          const isCurrent = norm(project.path) === currentPathNorm;
          const isProject = Boolean(project.path) && norm(project.path) !== norm(defaultCwd);
          const isProjectOpen = isProject && norm(project.path) === norm(projectPath);
          const firstPrompt = isCurrent ? items.find(item => item.kind === 'user')?.text : undefined;

          // Get threads for this project
          const projectThreads = (overview?.threads || [])
              .filter(thread => norm(thread.projectPath) === norm(project.path))
              .map(thread => {
                const liveTitle = sessions.find(s => s.sessionId === thread.id)?.title;
                return {
                  id: thread.id,
                  updatedAt: thread.updatedAt,
                  title: chatTitle(thread, liveTitle, thread.id === sessionId ? firstPrompt : undefined),
                };
              });
          if (isCurrent && sessionId && firstPrompt && !projectThreads.some(thread => thread.id === sessionId)) {
            const liveTitle = sessions.find(s => s.sessionId === sessionId)?.title;
            // Not saved yet, so it has no timestamp: Infinity sorts first and reads as "now".
            projectThreads.unshift({ id: sessionId, updatedAt: Number.POSITIVE_INFINITY, title: displayThreadTitle(liveTitle, firstPrompt) });
          }
          // A new chat still starting its session: show it right away, inert until it has an id.
          const draftPrompt = phase === 'connecting' && (newDraft === 'general' ? !isProject : newDraft === 'project' && isCurrent)
            ? items.find(item => item.kind === 'user')?.text : undefined;
          if (draftPrompt) projectThreads.unshift({ id: PENDING, updatedAt: Number.POSITIVE_INFINITY, title: displayThreadTitle(undefined, draftPrompt) });

          const archivedIds = new Set((overview?.threads ?? [])
            .filter(thread => thread.archived && norm(thread.projectPath) === norm(project.path))
            .map(thread => thread.id));
          const visibleThreads = projectThreads.filter(thread => !archivedIds.has(thread.id));
          const isCollapsed = isProject ? (collapsedProjects[project.path] ?? (visibleThreads.length === 0 && !isCurrent)) : false;
          visibleThreads.sort((a, b) =>
            (Number(pins.includes(pinKey(project.path, b.id))) - Number(pins.includes(pinKey(project.path, a.id))))
            || ((b.updatedAt ?? 0) - (a.updatedAt ?? 0)),
          );
          return (
            <div key={project.path || project.name}>
              {!isProject ? (
                <div className="mb-1 flex h-8 items-center justify-between px-2 pt-1">
                  <h2 className="text-[11px] font-medium text-mutedtext">Chats</h2>
                  <Button variant="ghost" size="icon" className="size-7" disabled={phase !== 'connected' && phase !== 'connecting'}
                    onClick={() => { leaveProject(); void newSession(); }} aria-label="New chat" title="New chat">
                    <Plus className="size-4" />
                  </Button>
                </div>
              ) : (
                <div className={cn('group/project flex items-center gap-1 rounded-md px-1 text-xs font-medium',
                  isProjectOpen ? 'bg-white/[0.08] text-text' : 'text-mutedtext')}>
                  <button type="button" title={project.name} aria-expanded={!isCollapsed} aria-current={isProjectOpen ? 'page' : undefined}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-1.5 text-left hover:text-text"
                    onClick={() => { toggleProject(project.path, !isCollapsed); openProject(project); }}>
                    {isCollapsed ? <Folder className="size-3.5 shrink-0" aria-hidden="true" /> : <FolderOpen className="size-3.5 shrink-0" aria-hidden="true" />}
                    <span className="truncate">{project.name}</span>
                  </button>
                  {project.id && (
                    <Popover open={projectMenu === project.id} onOpenChange={open => { setProjectMenu(open ? project.id! : ''); if (!open) setProjectRename(undefined); }}>
                      <PopoverTrigger asChild>
                        <button type="button" aria-label={`Project actions for ${project.name}`} title="Project actions"
                          className="rounded p-1 text-mutedtext opacity-0 transition-opacity hover:bg-white/10 hover:text-text group-hover/project:opacity-100 group-focus-within/project:opacity-100 [@media(hover:none)]:opacity-100">
                          <MoreHorizontal className="size-3.5" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-44 p-1">
                        {projectRename?.id === project.id ? (
                          <form className="space-y-2 p-2" onSubmit={event => { event.preventDefault(); void saveProjectName(project.id!, projectRename.name); }}>
                            <input autoFocus required maxLength={100} aria-label="Project name" value={projectRename.name}
                              className="w-full rounded border border-white/20 bg-black/20 px-2 py-1 text-xs"
                              onChange={event => setProjectRename({ id: project.id!, name: event.target.value })} />
                            <button type="submit" disabled={renaming || !projectRename.name.trim()} className="rounded bg-white/10 px-2 py-1 text-xs disabled:opacity-40">Save</button>
                          </form>
                        ) : (
                          <>
                            <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-white/10"
                              onClick={() => { setProjectMenu(''); setSettingsProject(project); }}><Settings className="size-3.5" />Project settings</button>
                            <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-white/10"
                              onClick={() => setProjectRename({ id: project.id!, name: project.name })}><Pencil className="size-3.5" />Rename</button>
                            {isNative && (
                              <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-white/10"
                                onClick={() => void relinkProjectFolder(project.id!, project.path)}><FolderOpen className="size-3.5" />Relink folder…</button>
                            )}
                            <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-danger hover:bg-white/10"
                              onClick={() => void removeProjectEntry(project.id!, project.path)}><Trash2 className="size-3.5" />Remove</button>
                          </>
                        )}
                      </PopoverContent>
                    </Popover>
                  )}
                  <button
                    type="button"
                    disabled={phase !== 'connected' && !(phase === 'connecting' && isCurrent)}
                    title={`New chat in ${project.name}`}
                    aria-label={`New chat in ${project.name}`}
                    onClick={() => void (isCurrent ? Promise.resolve(true) : connect(project.path)).then(ok => {
                      if (ok) { leaveProject(); void newSession(true); }
                    })}
                    className="rounded p-1 text-mutedtext opacity-0 transition-opacity hover:bg-white/10 hover:text-text group-hover/project:opacity-100 group-focus-within/project:opacity-100 [@media(hover:none)]:opacity-100 disabled:opacity-40"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
              )}

              {!isCollapsed && (
                <div className={cn('mt-1 space-y-0.5', isProject && 'pl-4')}>
                  {visibleThreads.length === 0 ? (
                    <div className="px-3 py-1 text-left text-[11.5px] text-faint">
                      No chats yet
                    </div>
                  ) : (
                    visibleThreads.map((thread) => {
                      const pending = thread.id === PENDING;
                      const active = pending || !projectPath && (openingChat ? thread.id === openingChat.id : !newDraft && isCurrent && thread.id === sessionId);
                      const key = pinKey(project.path, thread.id);
                      const pinned = pins.includes(key);
                      const busy = pending || chatRunning(thread.id);
                      const unread = chatUnread(thread.id);
                      const waiting = !pending && chatNeedsApproval(thread.id);
                      return (
                        <div key={thread.id} className={cn("group/thread flex min-h-8 items-center gap-1.5 rounded-lg pr-2.5 transition-colors hover:bg-white/[0.04] focus-within:bg-white/[0.04]", active && "bg-white/[0.08]")} onContextMenu={event => { event.preventDefault(); setMenu(key); }}>
                        <button
                          data-session-id={thread.id}
                          title={thread.title}
                          aria-current={active ? "true" : undefined}
                          type="button"
                          onClick={() => { leaveProject(); void openWorkspaceThread(project.path, thread.id, thread.title); }}
                          disabled={phase !== 'connected' && phase !== 'connecting'}
                          className={cn(
                            'flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-3 py-1.5 text-left text-[12.5px] transition-colors',
                            active
                              ? 'font-medium text-text'
                              : 'text-mutedtext hover:bg-white/[0.03] hover:text-text'
                          )}
                        >
                          {pinned && <Pin className="size-3 shrink-0 fill-current text-faint" aria-hidden="true" />}
                          <span className="truncate">{thread.title}</span>
                        </button>
                        {waiting ? <ShieldAlert className="size-3.5 shrink-0 text-text" role="status" aria-label="Needs your approval" />
                          : busy ? <LoaderCircle className="size-3.5 shrink-0 motion-safe:animate-spin text-accent" role="status" aria-label="Chat running" />
                          : unread ? <span role="status" aria-label="Unread result" title="Unread result" className="size-2 shrink-0 rounded-full bg-accent" />
                          : thread.updatedAt ? <span className="shrink-0 text-[11px] tabular-nums text-faint group-hover/thread:hidden group-focus-within/thread:hidden">{relativeAge(thread.updatedAt)}</span> : null}
                        {!pending && <Popover open={menu === key} onOpenChange={open => { setMenu(open ? key : ''); if (!open) setRename(undefined); }}>
                          <PopoverTrigger asChild><button type="button" aria-label="Chat actions" title="Chat actions" className={cn('rounded p-1 text-mutedtext hover:bg-white/10 group-hover/thread:inline-flex group-focus-within/thread:inline-flex [@media(hover:none)]:inline-flex', menu === key ? 'inline-flex' : 'hidden')}><MoreHorizontal className="size-4" /></button></PopoverTrigger>
                          <PopoverContent align="end" className="w-40 p-1">
                            {rename?.key === key ? <form className="space-y-2 p-2" onSubmit={event => { event.preventDefault(); void saveTitle(project.path, thread.id, rename.title); }}>
                              <input autoFocus required maxLength={100} aria-label="Chat title" value={rename.title}
                                className="w-full rounded border border-white/20 bg-black/20 px-2 py-1 text-xs"
                                onChange={event => setRename({ key, title: event.target.value })} />
                              <button type="submit" disabled={renaming || !rename.title.trim()} className="rounded bg-white/10 px-2 py-1 text-xs disabled:opacity-40">Save</button>
                            </form> : <>
                              <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-white/10"
                                onClick={() => { togglePin(key); setMenu(''); }}><Pin className={cn('size-3.5', pinned && 'fill-current')} aria-hidden="true" />{pinned ? 'Unpin' : 'Pin'}</button>
                              <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-white/10"
                                onClick={() => setRename({ key, title: thread.title })}><Pencil className="size-3.5" aria-hidden="true" />Rename</button>
                            </>}
                            <button type="button" disabled={busy} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-white/10 disabled:opacity-40" onClick={() => void archive(project.path, thread.id)}><Archive className="size-3.5" aria-hidden="true" />Archive</button>
                            <button type="button" disabled={busy} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs text-danger hover:bg-white/10 disabled:opacity-40" onClick={() => removeThread(project.path, thread.id)}><Trash2 className="size-3.5" aria-hidden="true" />Delete</button>
                          </PopoverContent>
                        </Popover>}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Profile / Account, with the Undo bar just above it */}
      <div className="relative mt-auto border-t border-border p-2">
        <UndoToast />
        {archiveError && <ErrorCard float="inset-x-2 bottom-full mb-2" message={archiveError} onDismiss={() => setArchiveError('')} />}
        <div className="flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors hover:bg-white/[0.04]">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {overview?.user?.avatar ? (
              <img
                src={overview.user.avatar}
                alt=""
                className="size-6 rounded-full object-cover shrink-0 ring-1 ring-white/15"
              />
            ) : overview?.user?.name ? (
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/[0.08] text-[10.5px] font-semibold text-text ring-1 ring-white/15" aria-hidden="true">
                {overview.user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('')}
              </span>
            ) : (
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/[0.06] text-mutedtext ring-1 ring-white/10"><UserRound className="size-3.5" aria-hidden="true" /></span>
            )}
            <div className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-medium text-text" title={overview?.user?.name || 'Command Code'}>
                {overview?.user?.name || 'Command Code'}
              </span>
              {overview?.user?.plan && (
                <span className="block truncate text-[11px] text-faint" title={overview.user.plan}>
                  {overview.user.plan}
                </span>
              )}
            </div>
          </div>
          <Button variant="ghost" size="icon" className="size-7 shrink-0 text-mutedtext hover:text-text" title="Settings" aria-label="Open settings" onClick={openSettings}>
            <Settings className="size-3.5" />
          </Button>
        </div>
      </div>
      {newProjectOpen && (
        <ProjectModal
          mode="create"
          close={() => setNewProjectOpen(false)}
          onCreated={created => openProject(created)}
        />
      )}
      {settingsProject && (
        <ProjectModal
          mode="settings"
          project={settingsProject}
          close={() => setSettingsProject(null)}
        />
      )}
    </aside>
  );
}
