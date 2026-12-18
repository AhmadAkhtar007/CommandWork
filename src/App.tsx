import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels';
import { ArrowLeft, Maximize2, Minus, PanelLeft, PanelRight, Plus, Search, Settings as SettingsIcon } from 'lucide-react';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Workspace, type WorkspaceMode } from './components/Workspace';

// Settings (and Connectors inside it) load on first open.
const Settings = lazy(() => import('./components/Settings').then(m => ({ default: m.Settings })));
import { request, setPowerSave } from './lib/bridge';
import { applyContentTextSize, keepAwakeWhileWorking } from './lib/preferences';
import { Composer } from './components/Composer';
import { Sidebar } from './components/Sidebar';
import { ProjectOverview, type Project } from './components/ProjectOverview';
import { ThreadSearch } from './components/ThreadSearch';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NewChatIntro, Transcript } from './components/Transcript';
import { Button } from './components/ui/button';
import { TooltipProvider } from './components/ui/tooltip';
import { basename, chatTitle, errorMessage } from './lib/utils';
import { connect, newSession, openSession, openWorkspaceThread, start, toggleSidebar } from './state/actions';
import { getState, setState } from './state/store';
import { useAppState } from './state/store';
import { ErrorCard } from './components/ErrorCard';

function TopBar({ closeProject, reserveWindowControls }: {
  closeProject?: () => void; reserveWindowControls: boolean;
}) {
  const { cwd, sessions, sessionId, items, defaultCwd, workspaceOpen, openingChat, newDraft, overview } = useAppState();
  const projectName = cwd && cwd !== defaultCwd ? basename(cwd) : '';
  const activeSession = sessions.find((s) => s.sessionId === sessionId);
  const isNewChat = items.length === 0;
  // Session ids are unique, so match on id alone (exact path comparison missed case differences on Windows).
  const indexedSession = overview?.threads.find(thread => thread.id === sessionId);
  const threadTitle = openingChat?.title ?? (newDraft || isNewChat ? null :
    chatTitle(indexedSession, activeSession?.title, items.find(item => item.kind === 'user')?.text));

  return (
    <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-white/[0.04] px-5 select-none [-webkit-app-region:drag] [&_button]:[-webkit-app-region:no-drag]">
      <div className="flex items-center gap-2 min-w-0">
        {closeProject ? <Button variant="ghost" size="sm" onClick={closeProject}>
          <ArrowLeft className="size-4" /> Back to chat
        </Button> : threadTitle && (
          <>
            <h1 className="truncate text-[13px] font-semibold text-text">{threadTitle}</h1>
            {projectName && <span title={cwd ?? undefined} className="truncate text-[12px] text-mutedtext">{projectName}</span>}
          </>
        )}
      </div>

      <div className="flex items-center gap-1 text-mutedtext" style={reserveWindowControls ? { marginRight: 'max(0px, calc(100vw - env(titlebar-area-width, 100vw)))' } : undefined}>
        {/* Once the panel is open it has its own close button, so this one only opens it. */}
        {!closeProject && !workspaceOpen && <Button variant="ghost" size="icon" aria-label="Open workspace" title="Open workspace" onClick={()=>setState({workspaceOpen:true})}><PanelRight className="size-4" /></Button>}
      </div>
    </header>
  );
}

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<string>();
  const [searchOpen, setSearchOpen] = useState(false);
  // Anywhere in the app can open Settings on a section (e.g. "See all" in the usage panel).
  useEffect(() => {
    const open = (event: Event) => { setSearchOpen(false); setSettingsSection((event as CustomEvent<string>).detail); setSettingsOpen(true); };
    window.addEventListener('cw-open-settings', open);
    return () => window.removeEventListener('cw-open-settings', open);
  }, []);
  const [searchArchived, setSearchArchived] = useState(false);
  const [project, setProject] = useState<Project>();
  const [projectFilesOpen, setProjectFilesOpen] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('compact');
  const [floatingChatOpen, setFloatingChatOpen] = useState(false);
  const workspacePanelRef = usePanelRef();
  const prevWorkspaceMode = useRef<WorkspaceMode>('compact');
  const { phase, error, cwd, sidebarOpen, bootReady, workspaceOpen, selectedArtifact, items, permissions, learnedTaste, openingChat, newDraft, failedChat, sessionId, running } = useAppState();
  const prevRunning = useRef(Boolean(running));
  const home = !openingChat && !learnedTaste && !items.length && (newDraft || (!sessionId && !permissions.length));
  const showWorkspace = project ? projectFilesOpen : workspaceOpen;

  // When the assistant starts using the browser in this chat, open the side panel so you can watch.
  // Only when it starts: a panel you close stays closed for the rest of that run.
  useEffect(() => {
    let using = '';
    return window.commandwork?.onBrowser(state => {
      if (state.agentTabId && !using) setState({ workspaceOpen: true, showBrowserTab: state.agentTabId });
      using = state.agentTabId;
    });
  }, []);

  useEffect(() => {
    const wasRunning = prevRunning.current;
    prevRunning.current = Boolean(running);
    if (!wasRunning && running && showWorkspace && workspaceMode === 'full' && !settingsOpen && !project) {
      setFloatingChatOpen(true);
    }
  }, [running, showWorkspace, workspaceMode, settingsOpen, project]);

  // Widening the panel past compact hides the chat list to give the chat room; going back brings it back,
  // but only if the app hid it (a sidebar the user reopened, or closed themselves, is left alone).
  const sidebarAutoHidden = useRef(false);
  useEffect(() => {
    if (sidebarOpen) sidebarAutoHidden.current = false;
  }, [sidebarOpen]);

  useEffect(() => {
    const prev = prevWorkspaceMode.current;
    prevWorkspaceMode.current = workspaceMode;
    if (prev === workspaceMode) return;
    let sidebar = sidebarOpen;
    if (workspaceMode === 'compact' && sidebarAutoHidden.current) {
      sidebarAutoHidden.current = false;
      sidebar = true;
      toggleSidebar(true);
    } else if (prev === 'compact' && workspaceMode !== 'compact' && showWorkspace && !settingsOpen && sidebarOpen) {
      toggleSidebar(false);
      sidebar = false;
      sidebarAutoHidden.current = true;
    }
    if (!showWorkspace || settingsOpen) return;
    if (workspaceMode === 'compact') {
      workspacePanelRef.current?.resize(sidebar ? '32%' : '40%');
    } else if (workspaceMode === 'medium') {
      workspacePanelRef.current?.resize(sidebar ? '40%' : '50%');
    }
  }, [workspaceMode, showWorkspace, settingsOpen, sidebarOpen, workspacePanelRef]);

  // Docked workspace modes have no floating chat.
  const [shownMode, setShownMode] = useState(workspaceMode);
  if (shownMode !== workspaceMode) {
    setShownMode(workspaceMode);
    if (showWorkspace && !settingsOpen && (workspaceMode === 'compact' || workspaceMode === 'medium')) setFloatingChatOpen(false);
  }

  function openProject(next: Project) {
    setProject(next);
    setProjectFilesOpen(false);
    setState({ newDraft: 'project' });
    if (getState().phase === 'connected' && getState().cwd !== next.path) {
      void connect(next.path);
    }
  }

  function closeProject() {
    setProject(undefined);
    setProjectFilesOpen(false);
  }

  async function startProjectChat(projectPath: string) {
    if (getState().phase !== 'connected') return;
    if (getState().cwd !== projectPath && !await connect(projectPath)) return;
    closeProject();
    void newSession(true);
  }

  function openProjectChat(projectPath: string, id: string, title: string) {
    closeProject();
    void openWorkspaceThread(projectPath, id, title);
  }

  useEffect(() => {
    applyContentTextSize();
    start();
  }, []);

  useEffect(() => {
    void setPowerSave(Boolean(running && keepAwakeWhileWorking()));
  }, [running]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const mod = event.metaKey || event.ctrlKey;
      if (event.key === 'Escape' && settingsOpen && !event.defaultPrevented) { setSettingsOpen(false); return; }
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (getState().phase === 'connected') { setSettingsOpen(false); setSearchArchived(false); setSearchOpen(open => !open); }
        return;
      }
      if (mod && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        toggleSidebar();
        return;
      }

    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen]);

  useEffect(()=>{
    if(selectedArtifact || items.some(item=>item.kind==='tool' && item.title.includes('commandwork_browser') && ['pending','in_progress'].includes(item.status)))setState({workspaceOpen:true});
  },[selectedArtifact,items]);

  // A chat that has started replaces the project page.
  if (project && !newDraft && items.length > 0) closeProject();

  if (!bootReady) return (
    <div className="flex h-full flex-col items-center justify-center gap-5 bg-[#09090b] text-text" role="status">
      <img src={import.meta.env.BASE_URL + 'wordmark.svg'} alt="CommandWork" className="h-auto w-[320px] max-w-[75vw]" />
      <p className="text-sm text-mutedtext">Taste-led AI for Knowledge Work</p>
    </div>
  );

  return (
    <TooltipProvider delayDuration={300}>
      <div className="relative flex h-full overflow-hidden">
        {!sidebarOpen && !settingsOpen && (
          <aside aria-label="Quick navigation" className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-white/[0.07] bg-surface py-3 select-none">
            <Button variant="ghost" size="icon" className="size-7 text-mutedtext hover:text-text" onClick={() => toggleSidebar(true)} aria-label="Open sidebar" title="Open sidebar (Ctrl+B)">
              <PanelLeft className="size-4" />
            </Button>
            <Button variant="ghost" size="icon" className="size-7 text-mutedtext hover:text-text" disabled={phase !== 'connected'} onClick={() => { closeProject(); void newSession(); }} aria-label="New chat" title="New Chat">
              <Plus className="size-4" />
            </Button>
            <Button variant="ghost" size="icon" className="size-7 text-mutedtext hover:text-text" disabled={phase !== 'connected'} onClick={() => { setSearchArchived(false); setSearchOpen(true); }} aria-label="Search chats" title="Search (Ctrl+K)">
              <Search className="size-4" />
            </Button>
            <Button variant="ghost" size="icon" className="mt-auto size-7 text-mutedtext hover:text-text" onClick={() => { setSearchOpen(false); setSettingsOpen(true); }} aria-label="Open settings" title="Settings">
              <SettingsIcon className="size-4" />
            </Button>
          </aside>
        )}
        <Group orientation="horizontal" className="flex-1 min-w-0">
        {sidebarOpen && !settingsOpen && <><Panel defaultSize="20%" minSize="180px" maxSize="35%"><Sidebar openSearch={archived => { setSearchArchived(Boolean(archived)); setSearchOpen(true); }}
          projectPath={project?.path} openProject={openProject} leaveProject={closeProject}
          openSettings={() => { setSearchOpen(false); setSettingsOpen(true); }} /></Panel><Separator className="relative w-px cursor-col-resize after:absolute after:inset-y-0 after:-inset-x-1 after:content-[''] transition-colors hover:bg-white/25 focus:bg-white/25 focus:outline-none" aria-label="Resize sidebar" /></>}
        {(!showWorkspace || workspaceMode !== 'full' || settingsOpen) && (
          <Panel defaultSize={showWorkspace ? (workspaceMode === 'medium' ? '40%' : '48%') : '80%'} minSize="360px">
          <div className="relative flex h-full min-w-0 flex-1 flex-col">
            {settingsOpen ? <Suspense fallback={null}><Settings close={() => { setSettingsOpen(false); setSettingsSection(undefined); }} project={project} initialSection={settingsSection} /></Suspense> : <>
            <TopBar reserveWindowControls={!showWorkspace} closeProject={project ? closeProject : undefined} />
            {error && phase !== 'connecting' && <ErrorCard float="inset-x-0 top-[60px] px-4" message={errorMessage(error)} onDismiss={() => setState({ error: null })} action={{ label: 'Try again', onClick: () => void (failedChat?.projectPath ? openWorkspaceThread(failedChat.projectPath, failedChat.id, failedChat.title) : failedChat ? openSession(failedChat.id, failedChat.title) : connect(cwd ?? undefined)) }} />}
            {project ? <ProjectOverview key={project.path} project={project} startChat={() => void startProjectChat(project.path)}
              openChat={(id, title) => openProjectChat(project.path, id, title)} browseFiles={() => setProjectFilesOpen(true)} /> : <>
            <div className={home ? 'flex min-h-0 flex-1 flex-col overflow-y-auto' : 'flex min-h-0 flex-1 flex-col'}>
            {home && <div className="flex-1" />}
            {openingChat ? <div role="status" className="flex flex-1 items-center justify-center text-sm text-mutedtext">Loading conversation…</div> : home ? <NewChatIntro /> : <ErrorBoundary><Transcript /></ErrorBoundary>}
            {learnedTaste && <div role="status" className="mx-auto mb-2 w-full max-w-[720px] px-3 text-xs text-mutedtext">
              <span>Learned for {learnedTaste.scope === 'global' ? 'all workspaces' : learnedTaste.project}. {learnedTaste.rule}</span>
              <button type="button" className="ml-2 underline" onClick={()=>void request('taste:undo',{id:learnedTaste.id})
                .then(()=>setState({learnedTaste:undefined})).catch(error=>setState({error:errorMessage(error)}))}>Undo</button>
              <button type="button" className="ml-2 underline" onClick={()=>setState({learnedTaste:undefined})}>Dismiss</button>
            </div>}
            <Composer />
            {/* New chat: headline and composer sit centred, as in Command Code. */}
            {home && <div className="flex-1" />}
            </div>
            </>}
            </>}
          </div>
          </Panel>
        )}
        {showWorkspace && !settingsOpen && <>
          {workspaceMode !== 'full' && <Separator className="relative w-px cursor-col-resize after:absolute after:inset-y-0 after:-inset-x-1 after:content-[''] transition-colors hover:bg-white/25 focus:bg-white/25 focus:outline-none" aria-label="Resize workspace" />}
          <Panel panelRef={workspacePanelRef} defaultSize={workspaceMode === 'full' ? '80%' : workspaceMode === 'medium' ? '40%' : '32%'} minSize="280px"><Workspace key={project?.path ?? 'chat'} obscured={searchOpen} projectPath={project?.path}
            mode={workspaceMode} onCycleMode={() => setWorkspaceMode(m => m === 'compact' ? 'medium' : m === 'medium' ? 'full' : 'compact')}
            onResetMode={() => setWorkspaceMode('compact')}
            closeProjectFiles={() => { setWorkspaceMode('compact'); setProjectFilesOpen(false); }} /></Panel>
        </>}
        </Group>
        {showWorkspace && workspaceMode === 'full' && !settingsOpen && !project && (
          <section
            aria-label="Floating chat"
            className="absolute right-4 bottom-4 z-30 flex w-[420px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border-strong bg-[#111114]/95 text-text shadow-[0_24px_80px_rgba(0,0,0,0.75)] ring-1 ring-white/[0.04] backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2">
              <button
                type="button"
                onClick={() => setFloatingChatOpen(v => !v)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-medium text-text hover:text-white"
              >
                <span className="truncate">{home ? 'New chat' : 'Chat'}</span>
              </button>
              <button
                type="button"
                onClick={() => setFloatingChatOpen(v => !v)}
                className="rounded p-1 text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
                title={floatingChatOpen ? 'Collapse chat history' : 'Show chat history'}
                aria-label={floatingChatOpen ? 'Collapse chat history' : 'Show chat history'}
              >
                {floatingChatOpen ? <Minus className="size-3.5" /> : <Maximize2 className="size-3" />}
              </button>
            </div>
            {floatingChatOpen && (
              <div className="flex h-[320px] min-h-0 flex-col border-b border-border">
                {openingChat ? (
                  <div role="status" className="flex flex-1 items-center justify-center text-sm text-mutedtext">Loading conversation…</div>
                ) : home ? (
                  <NewChatIntro />
                ) : (
                  <ErrorBoundary><Transcript /></ErrorBoundary>
                )}
              </div>
            )}
            <div className="pt-2.5">
              <Composer compact />
            </div>
          </section>
        )}
        {searchOpen && !settingsOpen && <ThreadSearch initialArchived={searchArchived} close={() => setSearchOpen(false)} onSelect={closeProject} />}

      </div>
    </TooltipProvider>
  );
}
