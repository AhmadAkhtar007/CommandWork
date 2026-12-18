import { AcpSession } from './acp.mjs';
import { createController } from './controller.mjs';
import { defaultWorkspacePath, registerProject, tasteFiles, workspaceLocation } from './work-projects.mjs';
import { realpath } from 'node:fs/promises';

export function createChatRouter(options) {
  const chats = new Map();
  const activeTurns = new Set();
  const workspace = createController(options);
  let selected;
  let closed = false;
  let selection = 0;
  let standby = null;

  const sameKey = (cwd, kind) => `${process.platform === 'win32' ? cwd.toLowerCase() : cwd}|${kind}`;

  async function warmStandby(targetCwd) {
    if (closed || !targetCwd) return;
    try {
      const cwd = await realpath(targetCwd);
      const isChats = cwd === await realpath(defaultWorkspacePath).catch(() => null);
      const kind = isChats ? 'chats' : 'project';
      const key = sameKey(cwd, kind);
      if (closed || standby?.key === key) return;
      const previous = standby;
      const proj = await registerProject(cwd, isChats);
      const session = new AcpSession(cwd, options.launch, options.mcpServers, kind, tasteFiles(proj));
      standby = { key, session };
      previous?.session.close();
      session.warmup().catch(() => {
        if (standby?.session === session) standby = null;
      });
    } catch {
      // Ignore background warmup failures; connect() will report real errors on demand.
    }
  }

  function takeWarmSession(cwd, kind) {
    const key = sameKey(cwd, kind);
    if (!standby || standby.key !== key) return null;
    const session = standby.session;
    standby = null;
    void warmStandby(cwd);
    return session;
  }

  function select(chat) {
    selected = chat;
    options.select?.(chat?.state ?? null);
  }

  return {
    async dispatch(action, body = {}) {
      if (closed) throw new Error('The CommandWork window is closed.');
      if (action === 'state' && !selected && !standby) void warmStandby(defaultWorkspacePath);
      if (action === 'workspace:select') {
        const revision = ++selection;
        const result = await workspaceLocation(body.cwd);
        if (revision === selection) select(undefined);
        void warmStandby(result.cwd);
        return result;
      }
      if (action === 'chat:select') {
        ++selection;
        // Leaving for a new chat: keep a General session ready so the first message doesn't cold-start the CLI.
        if (!body.sessionId && !standby) void warmStandby(defaultWorkspacePath);
        const chat = chats.get(body.sessionId);
        select(chat);
        return chat ? chat.controller.dispatch('state') : null;
      }
      if (action === 'chat:start' || action === 'chat:open' || action === 'chat:reconnect') {
        const revision = ++selection;
        const existing = chats.get(body.sessionId);
        if (existing && action !== 'chat:reconnect') {
          select(existing);
          return existing.controller.dispatch('state');
        }
        const chat = { state: null };
        const buffered = [];
        chat.controller = createController({
          ...options,
          takeWarmSession,
          sharesWorkspace: () => chat.turn?.overlapping === true,
          emit(event) {
            if (event.kind === 'state') chat.state = event.data;
            if (!chat.id) {
              buffered.push(event);
              return;
            }
            if (selected === chat && event.kind === 'state') options.select?.(event.data);
            options.emit?.({ ...event, chatId: chat.id });
          },
        });
        try {
          const state = await chat.controller.dispatch(action === 'chat:start' ? 'connect' : 'reconnectThread', { ...body, skipLegacy: true });
          if (closed) throw new Error('The CommandWork window is closed.');
          chat.id = state.sessionId;
          chat.state = state;
          existing?.controller.close();
          chats.set(chat.id, chat);
          if (revision === selection) select(chat);
          for (const event of buffered) {
            if (!body.resume || event.kind !== 'update') options.emit?.({ ...event, chatId: chat.id });
          }
          return state;
        } catch (error) {
          chat.controller.close();
          throw error;
        }
      }
      if (action === 'disconnect') {
        ++selection;
        select(undefined);
        return {};
      }
      const chat = body.chatId ? chats.get(body.chatId) : selected;
      if (body.chatId && !chat) throw new Error('This chat has no active connection.');
      if (chat && action === 'prompt' && !chat.turn) {
        const cwd = chat.state.cwd;
        const turn = { cwd: process.platform === 'win32' ? cwd.toLowerCase() : cwd, overlapping: false };
        for (const active of activeTurns) {
          if (active.cwd === turn.cwd) active.overlapping = turn.overlapping = true;
        }
        activeTurns.add(turn);
        chat.turn = turn;
        try {
          return await chat.controller.dispatch(action, body);
        } finally {
          activeTurns.delete(turn);
          chat.turn = undefined;
        }
      }
      if (action === 'project:updateSettings') {
        standby?.session.close();
        standby = null;
      }
      return (chat?.controller ?? workspace).dispatch(action, body);
    },
    close() {
      closed = true;
      standby?.session.close();
      standby = null;
      for (const chat of chats.values()) chat.controller.close();
      chats.clear();
      workspace.close();
    },
  };

}
