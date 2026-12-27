/** Connecting, starting, opening and switching chats. */
import { pictureKey, pictureUrl } from '@/lib/pictures';
import { lastChat, newChatDefaults, rememberLastChat, startupChat } from '@/lib/preferences';
import type { AppState } from '@/lib/types';
import { isNative, onEvent, request } from '@/lib/bridge';
import type { Changes, Item, SessionInfo, SessionState, WorkspaceOverview } from '@/lib/types';
import { chatTitle, errorMessage } from '@/lib/utils';
import { emptyDraft, readDraft, writeDraft } from '@/lib/chat-draft';
import { chatView, forgetChat, getState, hasChatView, inChat, setState } from './store';
import { replay, endReplaySoon, pushNotice, applyPreference, storedArtifacts, applySessionState, handleEvent } from './chat-events';
import { DEFAULT_MODE, normalizeModeId } from '@/lib/modes';
import { changeConfig, changeMode } from './chat-settings';

let started = false;
export function start() {
  if (started) return;
  started = true;
  onEvent(event => event.chatId ? inChat(event.chatId, () => handleEvent(event)) : handleEvent(event));
  void hydrate();
}

export async function refreshOverview() {
  try {
    const overview = await request<WorkspaceOverview>('get-workspace-overview');
    if (overview) {
      const hidden = getState().deletedChat?.id;
      if (hidden) overview.threads = overview.threads.filter(thread => thread.id !== hidden);
      setState({ overview, defaultCwd: overview.defaultWorkspacePath ?? null });
    }
  } catch {
    // ignore
  }
}

async function hydrate() {
  const splashFloor = new Promise(resolve => setTimeout(resolve, 1500));
  try {
    await refreshOverview();
    if (isNative) void request<WorkspaceOverview['user'] & { configuredModel?: string; configOptions?: AppState['configOptions'] }>('account:profile')
      .then(({ configuredModel, configOptions, ...user }) => setState(current => ({
        configuredModel: configuredModel ?? current.configuredModel,
        configOptions: current.configOptions.length ? current.configOptions : (configOptions?.length ? configOptions : current.configOptions),
        overview: current.overview ? { ...current.overview, user: user.name ? user : current.overview.user } : null,
      }))).catch(() => {});
    const state = await request<SessionState | null>('state');
    if (state && state.cwd) {
      setState({ phase: 'connected', cwd: state.cwd, error: null });
      applySessionState(state);
      if (state.pending?.length) setState({ permissions: state.pending });
      if (state.running) {
        pushNotice('A turn was already running here. Wait for it to finish, or press Stop.', 'info');
      }
      await refreshSessions();
      return;
    }

    await connect();
    const last = startupChat() === 'last' ? lastChat() : null;
    if (last && getState().overview?.threads.some(thread => thread.id === last.sessionId && !thread.archived)) {
      await openWorkspaceThread(last.projectPath, last.sessionId, last.title);
    }
  } catch (error) {
    setState({ phase: 'idle', error: errorMessage(error) });
  } finally {
    await splashFloor;
    setState({bootReady: getState().phase === 'connected'});
  }
}

export function chatTitleFor(chatId: string) {
  const thread = getState().overview?.threads.find(item => item.id === chatId);
  return thread ? chatTitle(thread) : 'Your task is done.';
}

const RECENT_KEY = 'commandwork_recent_projects';

export function getRecentProjects(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveRecentProject(cwd: string) {
  if (!cwd) return;
  try {
    const list = getRecentProjects().filter((p) => p !== cwd);
    list.unshift(cwd);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 5)));
  } catch {
    // ignore
  }
}

export async function connect(cwd?: string) {
  const previous = getState().phase;
  if (previous === 'connecting') return false;
  setState({ phase: 'connecting', error: null });
  try {
    const target = cwd ? cwd.trim() : '';
    const state = await request<{ cwd: string }>('workspace:select', { cwd: target });
    const resolved = state.cwd ?? target;
    setState({
      phase: 'connected',
      newDraft: 'project', sessionId: null, running: false,
      failedChat: undefined,
      cwd: resolved,
      items: [],
      workspaceOpen: false,
      artifacts: [], selectedArtifact: null, taskElapsedMs: null,
      plan: [],
      permissions: [],
      error: null,
    });
    if (resolved && resolved !== getState().defaultCwd) saveRecentProject(resolved);
    void refreshOverview();
    await refreshSessions();
    return true;
  } catch (error) {
    setState({ phase: previous, error: errorMessage(error) });
    if (previous === 'connected') pushNotice(errorMessage(error), 'error');
    return false;
  }
}

export async function refreshSessions() {
  try {
    const result = await request<{ sessions: SessionInfo[] }>('sessions');
    setState({ sessions: result.sessions ?? [], sessionsLoaded: true });
  } catch {
    setState({ sessionsLoaded: true });
  }
}

export async function refreshChanges() {
  try {
    const changes = await request<Changes>('changes');
    setState({ changes });
  } catch {
    // a failed diff should never interrupt a turn
  }
}

const samePath = (a?: string | null, b?: string | null) => Boolean(a && b) && a!.replace(/[\\/]+$/, '').toLowerCase() === b!.replace(/[\\/]+$/, '').toLowerCase();

/** Removes a project from the list. If you are in it, you move to a new general chat, so it cannot linger as "the current folder". */
export async function removeProject(id: string, path: string) {
  await request('project:remove', { id });
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(getRecentProjects().filter(item => !samePath(item, path)))); } catch { /* the list still updates */ }
  if (samePath(getState().cwd, path)) {
    setState({ cwd: getState().defaultCwd });
    await newSession();
  }
  await refreshOverview();
}

export async function newSession(inProject = false) {
  // A chat that is starting keeps starting in the background; one still opening (no history yet) lands first.
  for (let waited = 0; getState().phase === 'connecting' && !startingChats && waited < 30_000; waited += 100) await new Promise(r => setTimeout(r, 100));
  const state = getState();
  if (state.phase !== 'connected' && !startingChats) return;
  draftSeq++;
  void request('chat:select').catch(() => {});
  setState({ phase: 'connected', newDraft: inProject ? 'project' : 'general', sessionId: null, running: false, items: [], plan: [], permissions: [], workspaceOpen: false, artifacts: [], selectedArtifact: null, taskElapsedMs: null, failedChat: undefined, error: null, contextUsage: undefined });
  // Saved defaults win over whatever the last chat used, when this session still offers them.
  const defaults = newChatDefaults();
  for (const [category, value] of [['model', defaults.model], ['thought_level', defaults.effort]] as const) {
    const option = getState().configOptions.find(o => o.category === category);
    if (value && option?.options?.some(choice => choice.value === value)) void changeConfig(option.id, value);
  }
  const mode = normalizeModeId(defaults.mode ?? DEFAULT_MODE);
  if (getState().modes?.availableModes.some(option => option.id === mode)) void changeMode(mode);
  requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus());
}

/** How many chats are coming up (new, or past ones reconnecting); other chats can still be opened meanwhile. */
let startingChats = 0;
/** Counts fresh drafts, so a chat that finishes starting can tell a new draft was opened meanwhile. */
let draftSeq = 0;

/** Readies the chat a message goes to. Returns where to send it, or null. A new chat keeps starting even if you open another chat meanwhile. */
/** A new chat changes its key when it starts: what you typed, queued or quoted meanwhile goes with it. */
function carryDraft(from: string, to: string) {
  const draft = readDraft(from);
  if (draft !== emptyDraft) { writeDraft(to, draft); writeDraft(from, emptyDraft); }
  setState(s => {
    const { [from]: queued, ...queues } = s.queues;
    const { [from]: quoted, ...references } = s.references;
    return {
      queues: queued ? { ...queues, [to]: queued } : s.queues,
      references: quoted ? { ...references, [to]: quoted } : s.references,
    };
  });
}

export async function prepareDraftSession(): Promise<{ sessionId: string; cwd: string } | null> {
  const { newDraft, cwd, defaultCwd, phase, sessionId, configOptions, modes, items: existingItems } = getState();
  if (phase !== 'connected') return null;
  if (!newDraft && !sessionId) return null;
  const desiredModel = configOptions.find(o => o.category === 'model' || o.id === 'model')?.currentValue;
  const desiredEffort = configOptions.find(o => o.category === 'thought_level' || o.id === 'effort')?.currentValue;
  const desiredMode = modes?.currentModeId;
  setState({ phase: 'connecting' });
  startingChats++;
  const seq = draftSeq;
  let leftDraft = false;
  try {
    if (!newDraft && await request<SessionState | null>('chat:select', { sessionId })) return { sessionId: sessionId!, cwd: cwd! };
    const state = await request<SessionState>(newDraft ? 'chat:start' : 'chat:open', {
      cwd: newDraft === 'general' ? defaultCwd : cwd, sessionId: newDraft ? undefined : sessionId,
      resume: !newDraft,
    });
    const id = state.sessionId;
    leftDraft = newDraft ? (draftSeq !== seq || getState().newDraft !== newDraft || getState().sessionId !== null) : getState().sessionId !== sessionId;
    // Opened another chat while this one started: fill this one in out of sight, and keep the chat on screen selected.
    const here = (callback: () => void) => leftDraft ? inChat(id, callback) : callback();
    const onScreen = getState().sessionId;
    if (leftDraft && onScreen) void request('chat:select', { sessionId: onScreen }).catch(() => {});
    if (newDraft) {
      carryDraft(JSON.stringify([cwd, 'draft:' + newDraft]), JSON.stringify([state.cwd, id]));
      here(() => setState({
        ...(leftDraft ? {} : chatView(id)),
        ...(existingItems.length ? { items: existingItems } : {}),
        cwd: state.cwd,
        sessionId: id,
        newDraft: undefined,
        ...(leftDraft ? { running: true } : {}),
      }));
      // The server only puts a new chat on screen if nothing was selected meanwhile; confirm it so its browser tabs show.
      if (!leftDraft) void request('chat:select', { sessionId: id }).catch(() => {});
      void refreshOverview();
    }
    here(() => applySessionState(state, existingItems.length > 0));
    if (newDraft) {
      const currentModel = state.configOptions?.find(o => o.category === 'model' || o.id === 'model')?.currentValue;
      const currentEffort = state.configOptions?.find(o => o.category === 'thought_level' || o.id === 'effort')?.currentValue;
      if (typeof desiredModel === 'string' && desiredModel && desiredModel !== currentModel) {
        const updated = await applyPreference('model', request<SessionState>('setConfig', { chatId: id, configId: 'model', value: desiredModel }), id);
        if (updated) here(() => applySessionState(updated));
      }
      if (typeof desiredEffort === 'string' && desiredEffort && desiredEffort !== currentEffort) {
        const updated = await applyPreference('effort setting', request<SessionState>('setConfig', { chatId: id, configId: 'effort', value: desiredEffort }), id);
        if (updated) here(() => applySessionState(updated));
      }
      if (desiredMode && desiredMode !== state.modes?.currentModeId) {
        const updated = await applyPreference('approval mode', request<SessionState>('setMode', { chatId: id, modeId: desiredMode }), id);
        if (updated) here(() => applySessionState(updated));
      }
      void request('thread:prefs', {
        projectPath: state.cwd,
        sessionId: state.sessionId,
        ...(typeof desiredModel === 'string' ? { model: desiredModel } : {}),
        ...(typeof desiredEffort === 'string' ? { effort: desiredEffort } : {}),
        ...(desiredMode ? { mode: desiredMode } : {}),
      }).catch(() => {});
    }
    return { sessionId: id, cwd: state.cwd };
  } finally {
    startingChats--;
    if (!leftDraft) setState({ phase: 'connected' });
  }
}

export async function openWorkspaceThread(projectPath: string, sessionId: string, title: string) {
  if (getState().phase !== 'connected' && !startingChats) return;
  rememberLastChat({ projectPath, sessionId, title });
  const previous = getState();
  const cachedView = chatView(sessionId);
  const cached = hasChatView(sessionId);
  const savedThread = previous.overview?.threads.find(t => t.id === sessionId && t.projectPath === projectPath);

  let localHistory: { items: Item[]; model?: string } | null = null;
  if (!cached) {
    localHistory = await request<{ items: Item[]; model?: string }>('thread:history', { sessionId }).catch(() => null);
  }
  const hasInstantHistory = cached || Boolean(localHistory?.items?.length);
  replay.active = replay.loading = !hasInstantHistory;
  clearTimeout(replay.timer);

  setState({
    ...cachedView,
    ...(localHistory?.items?.length ? { items: localHistory.items } : {}),
    configOptions: cachedView.configOptions?.length ? cachedView.configOptions : previous.configOptions,
    modes: cachedView.modes ?? previous.modes,
    cwd: projectPath,
    sessionId,
    newDraft: undefined,
    phase: hasInstantHistory ? 'connected' : 'connecting',
    openingChat: hasInstantHistory ? undefined : { id: sessionId, title },
    failedChat: undefined,
    error: null,
    artifacts: cachedView.artifacts?.length ? cachedView.artifacts : storedArtifacts(sessionId, projectPath),
  });

  try {
    let state = cached ? await request<SessionState | null>('chat:select', { cwd: projectPath, sessionId }) : null;
    if (!state) {
      replay.active = replay.loading = !hasInstantHistory;
      clearTimeout(replay.timer);
      state = await request<SessionState | null>('chat:open', { cwd: projectPath, sessionId, resume: hasInstantHistory });
    }
    if (state) {
      inChat(sessionId, () => applySessionState(state));
      const preferredModel = savedThread?.model ?? localHistory?.model;
      const preferredEffort = savedThread?.effort;
      const currentModel = state.configOptions?.find(o => o.category === 'model' || o.id === 'model')?.currentValue;
      const currentEffort = state.configOptions?.find(o => o.category === 'thought_level' || o.id === 'effort')?.currentValue;
      if (preferredModel && preferredModel !== currentModel) {
        const updated = await applyPreference('model', request<SessionState>('setConfig', { chatId: sessionId, configId: 'model', value: preferredModel }), sessionId);
        if (updated) inChat(sessionId, () => applySessionState(updated));
      }
      if (preferredEffort && preferredEffort !== currentEffort) {
        const updated = await applyPreference('effort setting', request<SessionState>('setConfig', { chatId: sessionId, configId: 'effort', value: preferredEffort }), sessionId);
        if (updated) inChat(sessionId, () => applySessionState(updated));
      }
      const preferredMode = normalizeModeId(savedThread?.mode ?? DEFAULT_MODE);
      if (preferredMode && preferredMode !== state.modes?.currentModeId && state.modes?.availableModes?.some(mode => mode.id === preferredMode)) {
        const updated = await applyPreference('approval mode', request<SessionState>('setMode', { chatId: sessionId, modeId: preferredMode }), sessionId);
        if (updated) inChat(sessionId, () => applySessionState(updated));
      }
    }
  } catch (error) {
    replay.active = false;
    if (/no longer exists in Command Code/.test(errorMessage(error))) {
      // The server already dropped it from the index; clear local caches and refresh the list.
      forgetChat(sessionId);
      setState({ ...previous, failedChat: undefined, error: errorMessage(error) });
      void refreshOverview();
    } else if (!hasInstantHistory) {
      setState({ ...previous, failedChat: { id: sessionId, title, projectPath }, error: errorMessage(error) });
    } else {
      inChat(sessionId, () => pushNotice(errorMessage(error), 'error'));
    }
  } finally {
    replay.loading = false;
    if (replay.active) endReplaySoon();
    else void restorePictures(sessionId);
    setState({ phase: 'connected', openingChat: undefined });
  }
}

/** Put saved pictures back on the messages they were sent with, unless the chat already shows them. */
export async function restorePictures(sessionId: string | null) {
  if (!sessionId) return;
  const saved = await request<Record<string, { data: string; mimeType: string }[]>>('pictures:load', { sessionId }).catch(() => null);
  if (!saved || !Object.keys(saved).length) return;
  inChat(sessionId, () => setState((s) => ({
    items: s.items.map(item => {
      if (item.kind !== 'user' || item.images?.length) return item;
      const pictures = saved[pictureKey(item.text)];
      return pictures?.length ? { ...item, images: pictures.map(pictureUrl) } : item;
    }),
  })));
}

export async function openSession(sessionId: string, title = 'Conversation') {
  const { cwd } = getState();
  if (cwd) await openWorkspaceThread(cwd, sessionId, title);
}

export async function reconnectThread() {
  const previous = getState();
  const { cwd, sessionId } = previous;
  if (!cwd || !sessionId || previous.running || previous.phase !== 'connected') return;
  setState({ phase: 'connecting', items: [], plan: [], permissions: [] });
  replay.active = true;
  replay.loading = true;
  clearTimeout(replay.timer);
  try {
    const state = await request<SessionState>('chat:reconnect', { cwd, sessionId });
    applySessionState(state);
    const failure = [...previous.items].reverse().find(item => item.kind === 'failure');
    if (failure) setState(current => ({ items: [...current.items, { ...failure, recovery: 'continue' }] }));
  } catch (error) {
    setState({ items: previous.items, plan: previous.plan, permissions: previous.permissions });
    pushNotice(errorMessage(error), 'error');
  } finally {
    replay.loading = false;
    endReplaySoon();
    setState({ phase: 'connected' });
  }
}
