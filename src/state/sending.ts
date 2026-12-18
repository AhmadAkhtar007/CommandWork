/** Sending messages, queued follow-ups and stopping a reply. */
import { pictureKey, pictureUrl } from '@/lib/pictures';
import { notify } from '@/lib/preferences';
import type { AppState, TurnUsage } from '@/lib/types';
import { request } from '@/lib/bridge';
import type { Changes, ConversationReference, QueuedFollowUp } from '@/lib/types';
import { errorMessage } from '@/lib/utils';
import { getState, inChat, setState } from './store';
import { pushNotice, nextId } from './chat-events';
import { chatTitleFor, refreshSessions, refreshOverview } from './chat-lifecycle';

const cancelledChats = new Set<string>();

export function currentThreadKey(state = getState()) {
  return JSON.stringify([state.cwd, state.newDraft ? 'draft:' + state.newDraft : state.sessionId]);
}

export function setFollowUp(key: string, followUp?: QueuedFollowUp) {
  setState(state => {
    const queues = { ...state.queues };
    if (followUp) queues[key] = followUp;
    else delete queues[key];
    return { queues };
  });
}

export async function sendFollowUp(key: string) {
  const state = getState();
  const pending = state.queues[key];
  if (!pending || currentThreadKey(state) !== key || state.running || state.phase !== 'connected') return;
  setFollowUp(key);
  try {
    const paths = pending.files.length ? await window.commandwork!.stageAttachments(pending.files, state.cwd!) : [];
    const current = getState();
    if (currentThreadKey(current) !== key || current.running || current.phase !== 'connected') {
      throw new Error('Return to the conversation to send its follow-up.');
    }
    if (!(await send(pending.text, [...(pending.staged ?? []), ...paths], pending.references, { images: pending.images }))) {
      if (!getState().queues[key]) setFollowUp(key, { ...pending, automatic: false });
    }
  } catch (error) {
    if (!getState().queues[key]) setFollowUp(key, { ...pending, automatic: false });
    pushNotice(errorMessage(error), 'error');
  }
}

export async function send(
  text: string,
  attachments: string[] = [],
  references: ConversationReference[] = [],
  options?: { skipUserItem?: boolean; images?: { data: string; mimeType: string }[]; chat?: { sessionId: string; cwd: string } },
) {
  const value = text.trim();
  const state = getState();
  // A chat given explicitly may be off screen (you opened another while it started); its updates go to it, not the screen.
  const elsewhere = Boolean(options?.chat && options.chat.sessionId !== state.sessionId);
  if (!value || (!options?.skipUserItem && state.running) || (!elsewhere && state.phase !== 'connected')) return false;
  const key = elsewhere ? JSON.stringify([options!.chat!.cwd, options!.chat!.sessionId]) : currentThreadKey(state);
  const chatId = options?.chat?.sessionId ?? state.sessionId;
  if (!chatId) return false;
  try { localStorage.setItem('cw_active:' + chatId, '1'); } catch { /* Storage may be unavailable. */ }
  cancelledChats.delete(chatId);
  const files = attachments.length
    ? '\n\nUser attachments (workspace-relative paths): ' + JSON.stringify(attachments)
    : '';
  const excerpts = references.length
    ? '\n\nSelected excerpts from past conversations (quoted context): ' + JSON.stringify(references.map(({ title, excerpts }) => ({ title, excerpts })))
    : '';
  const pictureUrls = options?.images?.map(pictureUrl);
  // Keep a copy on disk so the pictures come back when this chat is reopened.
  if (options?.images?.length) void request('pictures:save', { sessionId: chatId, key: pictureKey(value + files), pictures: options.images }).catch(() => {});
  inChat(chatId, () => setState(s => {
    const items = options?.skipUserItem
      ? s.items.map(item => item.kind === 'user' && item.id.startsWith('optimistic-')
          ? { ...item, text: value + files, references, images: pictureUrls }
          : item)
      : [...s.items, { id: nextId(), kind: 'user' as const, text: value + files, references, images: pictureUrls }];
    return { items, plan: [], running: true };
  }));
  void refreshOverview();
  let complete = false;
  const startedAt = Date.now();
  try {
    const result = await request<{ stopReason?: string; _meta?: { usage?: TurnUsage }; failure?: { message: string; code?: number; recovery: Extract<AppState['items'][number], { kind: 'failure' }>['recovery'] } }>('prompt', { chatId, text: value + files + excerpts, images: options?.images });
    if (result?.failure) throw Object.assign(new Error(result.failure.message), result.failure);
    complete = result?.stopReason === 'end_turn' && !cancelledChats.has(chatId);
    const usage = result?._meta?.usage;
    if (usage) inChat(chatId, () => setState(s => {
      const index = s.items.findLastIndex(item => item.kind === 'assistant');
      return index < 0 ? {} : { items: s.items.map((item, i) => (i === index ? { ...item, usage } : item)) };
    }));
    if (complete) notify('done', 'Task finished', chatTitleFor(chatId));
    if (!complete && !cancelledChats.has(chatId) && result?.stopReason !== 'cancelled') {
      throw new Error(result?.stopReason?.replaceAll('_', ' ') || 'The agent ended without reporting completion.');
    }
  } catch (error) {
    if (!cancelledChats.has(chatId)) {
      const metadata = error as { recovery?: Extract<AppState['items'][number], { kind: 'failure' }>['recovery']; code?: number };
      const elapsedSeconds = Math.round((Date.now() - startedAt) / 1000);
      notify('failed', 'Task stopped', errorMessage(error));
      const changes = await request<Changes>('changes', { chatId }).catch(() => null);
      inChat(chatId, () => {
        setState(s => ({
          items: [...s.items, { id: nextId(), kind: 'failure', text: errorMessage(error), elapsedSeconds, changes: changes?.status.trim(), recovery: metadata?.recovery, code: metadata?.code }],
        }));
      });
    }
  } finally {
    inChat(chatId, () => setState({ running: false }));
    try { localStorage.removeItem('cw_active:' + chatId); } catch { /* Storage may be unavailable. */ }
    if (currentThreadKey() === key) await refreshSessions();
    void refreshOverview();
  }
  const pending = getState().queues[key];
  if (pending?.automatic) {
    if (complete && currentThreadKey() === key) void sendFollowUp(key);
    else setFollowUp(key, { ...pending, automatic: false });
  }
  return complete;
}

export async function cancel() {
  const chatId = getState().sessionId;
  if (!chatId) return;
  cancelledChats.add(chatId);
  try {
    await request('cancel', { chatId });
  } catch (error) {
    pushNotice(errorMessage(error), 'error');
  }
}

/** Answers an approval for its whole app: for this chat, always, or reject. */
