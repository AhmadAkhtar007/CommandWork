import { request } from '@/lib/bridge';
import type { WorkspaceThread } from '@/lib/types';
import { errorMessage } from '@/lib/utils';
import { forgetChat, getState, setState } from './store';
import { newSession, refreshOverview } from './chat-lifecycle';

/** How long the Undo toast shows before a deleted chat's files are removed. */
export const UNDO_MS = 5000;

let pending: { projectPath: string; id: string; thread?: WorkspaceThread; timer: number; done: (error?: string) => void } | undefined;

/**
 * Deletes a chat in one click with a short Undo: it leaves every list at once, and its files are removed
 * when the toast goes, when another chat is deleted, or when the app closes.
 */
export function deleteChat(projectPath: string, id: string, done: (error?: string) => void = () => {}) {
  void finishDelete();
  const overview = getState().overview;
  const thread = overview?.threads.find(item => item.id === id);
  if (overview) setState({ overview: { ...overview, threads: overview.threads.filter(item => item.id !== id) } });
  setState({ deletedChat: { projectPath, id } });
  if (id === getState().sessionId) void newSession();
  pending = { projectPath, id, thread, timer: window.setTimeout(() => void finishDelete(), UNDO_MS), done };
}

/** Brings the deleted chat back, where it was. */
export function undoDelete() {
  if (!pending) return;
  window.clearTimeout(pending.timer);
  const { thread } = pending;
  pending = undefined;
  const overview = getState().overview;
  setState({ deletedChat: undefined });
  if (overview && thread) setState({ overview: { ...overview, threads: [...overview.threads, thread] } });
}

/** Removes the chat's files now. */
export async function finishDelete() {
  if (!pending) return;
  const { projectPath, id, timer, done } = pending;
  pending = undefined;
  window.clearTimeout(timer);
  try {
    await request('thread:delete', { projectPath, sessionId: id });
    forgetChat(id);
    done();
  } catch (error) {
    done(errorMessage(error));
  } finally {
    if (getState().deletedChat?.id === id) setState({ deletedChat: undefined });
    await refreshOverview();
  }
}

if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => void finishDelete());
