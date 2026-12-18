import { useSyncExternalStore } from 'react';
import type { AppState } from '@/lib/types';

const listeners = new Set<() => void>();

const initialState: AppState = {
  queues: {},
  references: {},
  bootReady: false,
  workspaceOpen: false,
  defaultCwd: null,
  artifacts: [],
  selectedArtifact: null,
  taskElapsedMs: null,
  phase: 'idle',
  cwd: null,
  error: null,
  sessionId: null,
  sessions: [],
  sessionsLoaded: false,
  items: [],
  plan: [],
  permissions: [],
  configOptions: [],
  modes: {
    currentModeId: 'default',
    availableModes: [
      { id: 'default', name: 'Copilot', description: 'Asks before risky actions.' },
      { id: 'dont-ask', name: 'Autopilot', description: 'Full access. Never asks.' },
    ],
  },
  running: false,
  changes: null,
  changesOpen: false,
  sidebarOpen: true,
  supports: null,
  agent: null,
  overview: null,
};

let state: AppState = initialState;
const unreadChats = new Set<string>();
try {
  const saved: unknown = JSON.parse(localStorage.getItem('cw_unread_chats') ?? '[]');
  if (Array.isArray(saved)) for (const id of saved) if (typeof id === 'string') unreadChats.add(id);
} catch { /* Keep unread status for this window. */ }

function saveUnreadChats() {
  try { localStorage.setItem('cw_unread_chats', JSON.stringify([...unreadChats])); }
  catch { /* Keep unread status for this window. */ }
}

export function chatUnread(id: string) {
  return unreadChats.has(id);
}

export function getState() {
  return scope && (state.sessionId !== scope || state.newDraft) ? { ...state, ...chatView(scope), sessionId: scope, cwd: state.overview?.threads.find(thread => thread.id === scope)?.projectPath ?? null } : state;
}

export function setState(patch: Partial<AppState> | ((current: AppState) => Partial<AppState>)) {
  if (scope && (state.sessionId !== scope || state.newDraft)) {
    const current = getState();
    const next = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) };
    chatStates.set(scope, chatFields(next));
    if (current.running && !next.running) {
      unreadChats.add(scope);
      saveUnreadChats();
    }
    if (!next.running) saveTranscript(scope, next.items);
    state = { ...state };
    for (const listener of listeners) listener();
    return;
  }
  const previous = state;
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  if (previous.sessionId && !previous.newDraft && (state.sessionId !== previous.sessionId || state.newDraft)) {
    chatStates.set(previous.sessionId, chatFields(previous));
  }
  if (state.sessionId && !state.newDraft) {
    if (unreadChats.delete(state.sessionId)) saveUnreadChats();
    chatStates.set(state.sessionId, chatFields(state));
    if (previous.items !== state.items && (!state.running || state.items.at(-1)?.kind === 'user') || previous.running && !state.running) {
      saveTranscript(state.sessionId, state.items);
    }
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

const chatStates = new Map<string, Partial<AppState>>();
let scope: string | undefined;
const chatFields = ({ items, plan, permissions, running, artifacts, selectedArtifact, taskElapsedMs,
  contextUsage, configOptions, modes, supports, agent, changes, workspaceOpen }: AppState) => ({
  items, plan, permissions, running, artifacts, selectedArtifact, taskElapsedMs,
  contextUsage, configOptions, modes, supports, agent, changes, workspaceOpen,
});

export function inChat(id: string, callback: () => void) {
  const previous = scope;
  scope = id;
  try { callback(); } finally { scope = previous; }
}

export function chatView(id: string): Partial<AppState> {
  const cached = chatStates.get(id);
  if (cached) return cached;
  try {
    const saved = localStorage.getItem('cw_transcript:' + id);
    if (saved) {
      const items: AppState['items'] = JSON.parse(saved);
      if (localStorage.getItem('cw_active:' + id)) {
        items.push({ id: 'interrupted:' + id, kind: 'notice', level: 'info', text: 'Run interrupted. Review any changes before sending again.' });
        localStorage.removeItem('cw_active:' + id);
        saveTranscript(id, items);
      }
      return { ...chatFields(initialState), items };
    }
  } catch { /* A legacy session can still replay from ACP. */ }
  return chatFields(initialState);
}

export function hasChatView(id: string) {
  return Boolean(chatView(id).items?.length);
}

/** A chat waiting on your approval, on screen or not. */
export function chatNeedsApproval(id: string) {
  const permissions = state.sessionId === id && !state.newDraft ? state.permissions : chatStates.get(id)?.permissions;
  return Boolean(permissions?.length);
}

export function chatRunning(id: string) {
  return state.sessionId === id && !state.newDraft ? state.running : Boolean(chatStates.get(id)?.running);
}

function saveTranscript(id: string, items: AppState['items']) {
  if (!items.length) return;
  const value = JSON.stringify(items);
  try { localStorage.setItem('cw_transcript:' + id, value); }
  catch {
    // Storage is full. Transcripts are only a cache (ACP can replay them), so drop the
    // other cached transcripts rather than let settings and pins start failing too.
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('cw_transcript:') && key !== 'cw_transcript:' + id) localStorage.removeItem(key);
      }
      localStorage.setItem('cw_transcript:' + id, value);
    } catch { /* ACP retains its native session. */ }
  }
}

/** Drop everything this window cached about a chat that was deleted or no longer exists. */
export function forgetChat(id: string) {
  unreadChats.delete(id);
  saveUnreadChats();
  chatStates.delete(id);
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('cw_') && key !== 'cw_thread_pins' && key !== 'cw_unread_chats' && key.includes(id)) localStorage.removeItem(key);
    }
    const pins: unknown = JSON.parse(localStorage.getItem('cw_thread_pins') ?? '[]');
    if (Array.isArray(pins)) {
      localStorage.setItem('cw_thread_pins', JSON.stringify(pins.filter(pin => typeof pin !== 'string' || !pin.includes(JSON.stringify(id)))));
    }
  } catch { /* Storage may be unavailable. */ }
}
