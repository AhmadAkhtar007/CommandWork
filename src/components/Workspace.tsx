import { Maximize2, Minimize2, PanelRight } from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { isNative } from '@/lib/bridge';
import { errorMessage } from '@/lib/utils';
import { currentThreadKey, refreshChanges } from '@/state/actions';
import { setState, useAppState } from '@/state/store';
import { ErrorCard } from './ErrorCard';
import { HOME_LAYOUT, PAGE, kindOf, layoutKey, readLayout, type TabLayout, type TabType } from './workspace/panel-layout';
import { StartScreen } from './workspace/StartScreen';
import { TabStrip } from './workspace/TabStrip';
import { FilesView } from './workspace/FilesView';
import { BrowserView } from './workspace/BrowserView';
import { useWorkspaceFiles } from './workspace/useWorkspaceFiles';
import { useBrowserPanel } from './workspace/useBrowserPanel';

// Rarely opened views load on first use, so startup stays light.
const ChangesPanel = lazy(() => import('./ChangesPanel').then(m => ({ default: m.ChangesPanel })));
const SideChat = lazy(() => import('./SideChat').then(m => ({ default: m.SideChat })));

export type WorkspaceMode = 'compact' | 'medium' | 'full';

/** The side panel: one strip of tabs (start screens, Files, Changes, Side question, browser pages) and the tab shown. */
export function Workspace({
  obscured = false,
  projectPath,
  mode = 'compact',
  onCycleMode,
  onResetMode,
  closeProjectFiles,
}: {
  obscured?: boolean;
  projectPath?: string;
  mode?: WorkspaceMode;
  onCycleMode?: () => void;
  onResetMode?: () => void;
  closeProjectFiles?: () => void;
}) {
  const appState = useAppState();
  const { running, selectedArtifact, changes, phase, pendingUrl, pastedText, showBrowserTab } = appState;
  const thread = currentThreadKey(appState);
  const [omniQuery, setOmniQuery] = useState('');
  const [error, setError] = useState('');
  const [layout, setLayout] = useState<TabLayout>(() => readLayout(thread));
  // Each chat keeps its own tabs.
  const [layoutThread, setLayoutThread] = useState(thread);
  if (layoutThread !== thread) {
    setLayoutThread(thread);
    setLayout(readLayout(thread));
  }
  const files = useWorkspaceFiles({ projectPath, setError });
  const [browserShowing, setBrowserShowing] = useState(false);
  const browserPanel = useBrowserPanel({ showing: browserShowing, obscured, projectPath, thread, running, setError });
  const { browserState } = browserPanel;

  // Browser pages come from the main process. A page shows as a tab once it was opened here or the agent has used it.
  const pages = browserState?.tabs;
  const tabIds = (() => {
    const known = pages ? new Set(pages.map(page => PAGE + page.id)) : null;
    const ids = layout.order.filter(id => !id.startsWith(PAGE) || !known || known.has(id));
    for (const page of pages ?? []) {
      const id = PAGE + page.id;
      if (!ids.includes(id) && page.url && page.url !== 'about:blank') ids.push(id);
    }
    return ids.length ? ids : ['home'];
  })();
  // The agent's page takes the place of an untouched start screen, as a tab opened by hand would.
  const agentPage = browserState?.agentTabId ? PAGE + browserState.agentTabId : '';
  if (agentPage && tabIds.includes(agentPage) && !layout.order.includes(agentPage) && kindOf(layout.active) === 'home') {
    tabIds.splice(tabIds.indexOf(agentPage), 1);
    tabIds.splice(Math.max(0, tabIds.indexOf(layout.active)), tabIds.includes(layout.active) ? 1 : 0, agentPage);
  }
  // Opened because the assistant started on a page: show that page, even if the reply has ended since.
  if (showBrowserTab && tabIds.includes(PAGE + showBrowserTab)) {
    setState({ showBrowserTab: undefined });
    if (layout.active !== PAGE + showBrowserTab) {
      const order = layout.order.includes(PAGE + showBrowserTab) ? layout.order
        : layout.order.map(id => (id === layout.active && kindOf(id) === 'home' ? PAGE + showBrowserTab : id));
      setLayout({ order: order.includes(PAGE + showBrowserTab) ? order : [...order, PAGE + showBrowserTab], active: PAGE + showBrowserTab });
    }
  }
  const activeId = agentPage && tabIds.includes(agentPage) && !tabIds.includes(layout.active) ? agentPage
    : tabIds.includes(layout.active) ? layout.active : tabIds[tabIds.length - 1];
  const tab = kindOf(activeId);

  // When the agent switches pages, a browser tab follows it.
  const target = browserState?.targetId ?? '';
  const [followedTarget, setFollowedTarget] = useState(target);
  if (followedTarget !== target) {
    setFollowedTarget(target);
    if ((tab === 'browser' || target === browserState?.agentTabId) && target && tabIds.includes(PAGE + target) && activeId !== PAGE + target) {
      setLayout(current => ({ ...current, active: PAGE + target }));
    }
  }
  if (browserShowing !== (tab === 'browser')) setBrowserShowing(tab === 'browser');

  function commitLayout(next: TabLayout) {
    setLayout(next);
    try { localStorage.setItem(layoutKey(thread), JSON.stringify(next)); } catch { /* tabs still work, they just are not remembered */ }
  }

  function activate(id: string) {
    setError('');
    commitLayout({ order: tabIds, active: id });
    if (id.startsWith(PAGE)) void window.commandwork!.browser({ action: 'selectTab', id: id.slice(PAGE.length) }).catch(e => setError(errorMessage(e)));
    if (id === 'changes') void refreshChanges();
  }

  /** Put a tab where the start screen was, or at the end, and show it. */
  function place(id: string) {
    const order = tabIds.filter(existing => existing !== id);
    const home = order.indexOf(activeId);
    if (kindOf(activeId) === 'home' && home >= 0 && kindOf(id) !== 'home') order.splice(home, 1, id);
    else if (!tabIds.includes(id)) order.push(id);
    else order.splice(tabIds.indexOf(id), 0, id);
    setError('');
    commitLayout({ order, active: id });
    if (id === 'changes') void refreshChanges();
  }

  async function openKind(kind: TabType) {
    if (kind !== 'browser') return place(kind);
    if (!isNative) return place('home');
    try {
      const id = await window.commandwork!.browser({ action: 'newTab' });
      if (typeof id === 'string') place(PAGE + id);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function openBrowser(url: string) {
    await openKind('browser');
    browserPanel.navigateUrl(url);
  }

  // Pasted content clicked in the chat opens as a read-only text preview.
  useEffect(() => {
    if (pastedText === undefined) return;
    // The store asked to show pasted text: this effect carries out that request, it does not mirror state.
    // oxlint-disable-next-line react/set-state-in-effect
    place('files');
    files.showText('Pasted content', pastedText);
    setState({ pastedText: undefined });
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- keyed on the request alone; place is recreated every render.
  }, [pastedText]);

  // A web link clicked in the chat opens here.
  useEffect(() => {
    if (!pendingUrl || !isNative || projectPath) return;
    setState({ pendingUrl: undefined });
    void openBrowser(pendingUrl);
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- openBrowser reads current tabs; rerunning on it would reopen the link.
  }, [pendingUrl, projectPath]);

  function closeTab(id: string) {
    if (id.startsWith(PAGE)) {
      void window.commandwork!.browser({ action: 'closeTab', id: id.slice(PAGE.length) }).catch(e => setError(errorMessage(e)));
    }
    const index = tabIds.indexOf(id);
    const order = tabIds.filter(existing => existing !== id);
    if (!order.length) {
      // Closing the last tab closes the panel; it reopens on a fresh start screen.
      commitLayout(HOME_LAYOUT);
      closePanel();
      return;
    }
    const nextActive = id === activeId ? order[Math.min(index, order.length - 1)] : activeId;
    commitLayout({ order, active: nextActive });
    if (id === activeId && nextActive.startsWith(PAGE)) {
      void window.commandwork!.browser({ action: 'selectTab', id: nextActive.slice(PAGE.length) }).catch(() => {});
    }
  }

  function closePanel() {
    if (projectPath) return closeProjectFiles?.();
    if (mode !== 'compact') onResetMode?.();
    setState({ workspaceOpen: false });
  }

  function moveTab(id: string, before: string) {
    if (id === before) return;
    const order = tabIds.filter(existing => existing !== id);
    order.splice(order.indexOf(before), 0, id);
    commitLayout({ order, active: activeId });
  }

  const changeCount = useMemo(
    () => (changes?.status ?? '').split('\n').filter(Boolean).length,
    [changes?.status]
  );

  useEffect(() => {
    // Wait for the chat to connect: until then the server has no folder to read from.
    if (!selectedArtifact || !isNative || projectPath || phase !== 'connected') return;
    // The store asked to open a file: this effect carries out that request, it does not mirror state.
    // oxlint-disable-next-line react/set-state-in-effect
    place('files');
    void files.inspect({ name: selectedArtifact.split(/[\\/]/).pop() || selectedArtifact, path: selectedArtifact, directory: false });
    setState({ selectedArtifact: null });
    // inspect is recreated every render; the request is keyed on the artifact alone.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedArtifact, projectPath, phase]);

  const trimmedOmni = omniQuery.trim();
  const omniMatches = useMemo(() => {
    if (!trimmedOmni) return [];
    const q = trimmedOmni.toLowerCase();
    return files.visibleEntries.filter(e => e.name.toLowerCase().includes(q)).slice(0, 6);
  }, [files.visibleEntries, trimmedOmni]);

  function handleOmniSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!trimmedOmni) return;
    const looksLikeUrl = /^https?:\/\//i.test(trimmedOmni) || (/^[^\s]+\.[a-z]{2,}(\/.*)?$/i.test(trimmedOmni) && !omniMatches.length);
    if (!looksLikeUrl && omniMatches.length > 0) {
      const first = omniMatches[0];
      place('files');
      setOmniQuery('');
      void files.inspect(first);
      return;
    }
    setOmniQuery('');
    void openBrowser(trimmedOmni);
  }

  return (
    <aside className="relative flex h-full w-full min-w-0 flex-col border-l border-white/[0.07] bg-surface text-text">
      <header
        className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] pl-3 select-none [-webkit-app-region:drag] [&_button]:[-webkit-app-region:no-drag]"
        style={{ paddingRight: 'max(12px, calc(100vw - env(titlebar-area-width, 100vw) + 8px))' }}
      >
        <TabStrip tabIds={tabIds} activeId={activeId} pages={pages} agentTabId={browserState?.agentTabId} fileName={files.selected}
          changeCount={changeCount} running={running} onActivate={activate} onClose={closeTab} onMove={moveTab}
          onNew={() => place('home:' + crypto.randomUUID())} />
        {/* Empty header space still drags the window. */}
        <div className="min-w-2 flex-1" />

        <div className="flex shrink-0 items-center gap-0.5">
          {onCycleMode && (
            <button
              type="button"
              onClick={onCycleMode}
              className="rounded-md p-1.5 text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
              title={mode === 'full' ? 'Restore panel' : mode === 'medium' ? 'Expand panel (full)' : 'Expand panel (medium)'}
              aria-label={mode === 'full' ? 'Restore panel' : mode === 'medium' ? 'Expand panel (full)' : 'Expand panel (medium)'}
            >
              {mode === 'full' ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </button>
          )}
          <button
            type="button"
            className="rounded-md p-1.5 text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
            onClick={closePanel}
            title="Close panel"
            aria-label="Close panel"
          >
            <PanelRight className="size-4" />
          </button>
        </div>
      </header>

      {/* Start screen: what this chat made, what you can make, where you can go. */}
      {tab === 'home' && (
        <StartScreen
          query={omniQuery}
          onQueryChange={setOmniQuery}
          onSubmit={handleOmniSubmit}
          matches={omniMatches}
          deliverables={files.deliverables}
          changeCount={changeCount}
          onOpenFile={item => { place('files'); setOmniQuery(''); void files.inspect(item); }}
          onOpenUrl={url => { void openBrowser(url); setOmniQuery(''); }}
          onOpenKind={kind => void openKind(kind)}
        />
      )}

      {tab === 'files' && <FilesView files={files} setError={setError} />}

      {/* Changes Tab */}
      {tab === 'changes' && <Suspense fallback={null}><ChangesPanel embedded /></Suspense>}

      {/* Side Chat Tab */}
      {tab === 'sidechat' && <Suspense fallback={null}><SideChat /></Suspense>}

      {tab === 'browser' && <BrowserView panel={browserPanel} setError={setError} />}

      {error && <ErrorCard float="inset-x-0 top-[60px] px-3" message={error} onDismiss={() => setError('')} />}
    </aside>
  );
}
