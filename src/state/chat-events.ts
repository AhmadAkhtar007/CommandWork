/** Applying what Command Code sends (updates, results, notices) to the chat it belongs to. */
import { pictureUrl } from '@/lib/pictures';
import { curatedModes } from '@/lib/modes';
import { autoOpenOutputs, notify } from '@/lib/preferences';
import { extractDeliverablePath, translatePlanStep } from '@/lib/tool-label';
import type { EventMessage, Item, SessionState, SessionUpdate, ToolItem } from '@/lib/types';
import { getState, inChat, setState } from './store';
import { refreshOverview, restorePictures } from './chat-lifecycle';

export const nextId = () => crypto.randomUUID();

/** A past chat being replayed onto the screen: its updates are history, not live work. */
export const replay = { active: false, loading: false, timer: undefined as ReturnType<typeof setTimeout> | undefined };

export function endReplaySoon() {
  clearTimeout(replay.timer);
  replay.timer = setTimeout(() => {
    replay.active = false;
    void restorePictures(getState().sessionId);
  }, 300);
}

export function pushNotice(text: string, level: 'info' | 'error' = 'info') {
  setState((s) => ({ items: [...s.items, { id: nextId(), kind: 'notice', text, level }] }));
}

/** Apply a carried-over chat setting; if Command Code refuses it, say so instead of silently using the default. */
export async function applyPreference(label: string, call: Promise<SessionState>, chatId?: string) {
  try { return await call; }
  catch {
    const notice = () => pushNotice('Could not apply your ' + label + ' to this chat, so it is using the default.', 'error');
    if (chatId) inChat(chatId, notice); else notice();
    return null;
  }
}

export function storedArtifacts(sessionId: string, cwd: string) {
  try { return JSON.parse(localStorage.getItem('cw_outputs:'+cwd+':'+sessionId)||'[]') as import('@/lib/types').TaskArtifact[]; } catch {return [];}
}

export function applySessionState(state: SessionState | null, preserveRunning = false) {
  if (!state) {
    setState({ sessionId: null, running: false });
    return;
  }
  const current = getState();
  setState({
    sessionId: state.sessionId,
    ...(current.sessionId !== state.sessionId ? {contextUsage:undefined,artifacts:storedArtifacts(state.sessionId,state.cwd),selectedArtifact:null} : {}),
    configOptions: state.configOptions?.length ? state.configOptions : current.configOptions,
    modes: state.modes ?? current.modes,
    commands: state.commands?.length ? state.commands : current.commands,
    running: preserveRunning ? current.running : Boolean(state.running),
    permissions: state.pending ?? current.permissions,
    supports: state.supports ?? current.supports,
    agent: state.agent ?? current.agent,
  });
}

type ChunkKind = 'user' | 'assistant' | 'thought';

function appendChunk(items: Item[], kind: ChunkKind, text: string): Item[] {
  const last = items[items.length - 1];
  if (last && last.kind === kind) {
    return [...items.slice(0, -1), { ...last, text: last.text + text }];
  }
  return [...items, { id: nextId(), kind, text }];
}

function textFromContent(content: unknown): string | undefined {
  if (!Array.isArray(content)) return undefined;
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    const entry = block as Record<string, unknown>;
    if (entry.type === 'diff' && typeof entry.path === 'string') parts.push(entry.path);
    else if (entry.type === 'content') {
      const inner = entry.content as Record<string, unknown> | undefined;
      if (inner?.type === 'text' && typeof inner.text === 'string') parts.push(inner.text);
    } else if (entry.type === 'text' && typeof entry.text === 'string') parts.push(entry.text);
  }
  const joined = parts.join('\n').trim();
  return joined || undefined;
}

function upsertTool(update: SessionUpdate) {
  const toolCallId = update.toolCallId;
  if (!toolCallId) return;
  const detail = textFromContent(update.content);
  setState((s) => {
    const index = s.items.findIndex((item) => item.kind === 'tool' && item.toolCallId === toolCallId);
    if (index === -1) {
      if (update.sessionUpdate === 'tool_call_update') return {};
      const status = update.status ?? 'pending';
      const now = Date.now();
      const created: ToolItem = {
        id: nextId(),
        kind: 'tool',
        toolCallId,
        title: update.title ?? 'Tool call',
        toolKind: update.kind,
        status,
        detail,
        startedAt: now,
        finishedAt: status === 'completed' || status === 'failed' ? now : undefined,
      };
      return { items: [...s.items, created] };
    }
    const existing = s.items[index] as ToolItem;
    const items = [...s.items];
    const newStatus = update.status ?? existing.status;
    const newTitle = update.title ?? existing.title;
    const isTerminal = newStatus === 'completed' || newStatus === 'failed';
    items[index] = {
      ...existing,
      title: newTitle,
      status: newStatus,
      detail: detail ?? existing.detail,
      startedAt: existing.startedAt ?? Date.now(),
      finishedAt: isTerminal ? (existing.finishedAt ?? Date.now()) : undefined,
    };

    if (newStatus === 'completed') {
      const deliverable = extractDeliverablePath(newTitle);
      if (deliverable) {
        return { items, workspaceOpen: true, selectedArtifact: deliverable };
      }
    }

    return { items };
  });
}

function applyUpdate(update: SessionUpdate) {
  if (replay.active && !replay.loading) endReplaySoon();
  switch (update.sessionUpdate) {
    case 'usage_update': {
      const { used, size } = update;
      if (typeof used === 'number' && Number.isFinite(used) && used >= 0
        && typeof size === 'number' && Number.isFinite(size) && size > 0) setState({ contextUsage: { used, size } });
      return;
    }
    case 'user_message_chunk': {
      const content = update.content as { type?: string; text?: string; data?: string; mimeType?: string } | undefined;
      if (replay.active && content?.type === 'image' && typeof content.data === 'string' && typeof content.mimeType === 'string') {
        // Command Code replayed a picture: attach it to the message it belongs to.
        const url = pictureUrl({ data: content.data, mimeType: content.mimeType });
        setState((s) => {
          const last = s.items[s.items.length - 1];
          // The picture may arrive before the message's text: then it starts the message, and the text joins it.
          if (last?.kind !== 'user') return { items: [...s.items, { id: nextId(), kind: 'user', text: '', images: [url] }] };
          return { items: [...s.items.slice(0, -1), { ...last, images: [...(last.images ?? []), url] }] };
        });
        return;
      }
      const text = content?.text;
      if (!replay.active || !text) return;
      setState((s) => ({ items: appendChunk(s.items, 'user', text) }));
      return;
    }
    case 'agent_message_chunk': {
      const text = update.content?.text;
      if (!text) return;
      setState((s) => ({ items: appendChunk(s.items, 'assistant', text) }));
      return;
    }
    case 'agent_thought_chunk': {
      const text = update.content?.text;
      if (!text) return;
      setState((s) => ({ items: appendChunk(s.items, 'thought', text) }));
      return;
    }
    case 'tool_call':
    case 'tool_call_update':
      upsertTool(update);
      return;
    case 'plan': {
      const translatedEntries = Array.isArray(update.entries)
        ? update.entries.map((entry) => ({
            ...entry,
            content: translatePlanStep(entry.content ?? ''),
          }))
        : [];
      setState({ plan: translatedEntries });
      return;
    }
    case 'available_commands_update':
      if (Array.isArray(update.availableCommands)) setState({ commands: update.availableCommands });
      return;
    case 'config_option_update':
      if (Array.isArray(update.configOptions)) setState({ configOptions: update.configOptions });
      return;
    case 'current_mode_update':
      if (typeof update.currentModeId === 'string') {
        const next = update.currentModeId;
        setState((s) => {
          if (!s.modes) return {};
          const modes = { ...s.modes, currentModeId: next };
          // A switch the user made is already applied; one that differs came from the agent, so say so.
          if (replay.active || s.modes.currentModeId === next) return { modes };
          const name = curatedModes(modes).current.name;
          return { modes, items: [...s.items, { id: 'mode-' + Date.now(), kind: 'notice', level: 'info', text: `Switched to ${name}` }] };
        });
      }
      return;
    case 'session_info_update':
      if (typeof update.title === 'string') {
        const nextTitle = update.title;
        setState((s) => ({
          sessions: s.sessions.map((session) =>
            session.sessionId === s.sessionId ? { ...session, title: nextTitle } : session,
          ),
          ...(s.overview ? {
            overview: {
              ...s.overview,
              threads: s.overview.threads.map((thread) =>
                thread.id === s.sessionId && !thread.customTitle ? { ...thread, title: nextTitle } : thread,
              ),
            },
          } : {}),
        }));
      }
      return;
    default:
      return;
  }
}

export function handleEvent(event: EventMessage) {
  if (event.kind === "tasteLearned") { setState({ learnedTaste: event.data }); return; }
  if (event.kind === 'artifacts') {
    if(event.elapsedMs === undefined){setState({selectedArtifact:null,taskElapsedMs:null});return;}
    const current=getState();
    const artifacts=[...new Map([...current.artifacts,...event.data].map(file=>[file.path,file])).values()];
    if(current.sessionId && current.cwd)try{localStorage.setItem('cw_outputs:'+current.cwd+':'+current.sessionId,JSON.stringify(artifacts));}catch{}
    const items: Item[] = event.data.length ? [...current.items, { id: nextId(), kind: 'outputs', files: event.data }] : current.items;
    const deliverable = event.data.find(f => /\.(docx|xlsx|pptx|pdf|csv|md|html)$/i.test(f.path));
    const spotlightPath = deliverable?.path ?? (autoOpenOutputs() ? event.data[0]?.path : undefined) ?? current.selectedArtifact;
    const shouldOpenWorkspace = Boolean(deliverable?.path || (autoOpenOutputs() && event.data[0]?.path));
    setState({
      items,
      artifacts,
      selectedArtifact: spotlightPath,
      workspaceOpen: shouldOpenWorkspace ? true : current.workspaceOpen,
      taskElapsedMs: event.elapsedMs
    });
    return;
  }
  if (event.kind === 'state') {
    applySessionState(event.data);
    if (event.data?.running) void refreshOverview();
    return;
  }
  if (event.kind === 'update') {
    applyUpdate(event.data);
    return;
  }
  if (event.kind === 'permissionSettled') {
    setState((s) => ({ permissions: s.permissions.filter((pending) => pending.id !== event.data.id) }));
    return;
  }
  if (event.kind === 'permission') {
    notify('approval', 'Approval needed', event.data.app?.name ?? 'CommandWork');
    setState((s) => ({
      permissions: [...s.permissions.filter((pending) => pending.id !== event.data.id), event.data],
    }));
  }
}
