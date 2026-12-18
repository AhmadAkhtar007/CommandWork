import { getState } from '@/state/store';

/**
 * Every file action for a chat goes through here, naming the folder of the chat on screen. The engine may be
 * running a different chat, or none, so the app never asks it which folder is "current".
 */
export function chatFiles<T = unknown>(payload: Record<string, unknown>): Promise<T> {
  const chatPath = payload.projectPath ? undefined : getState().cwd ?? undefined;
  return window.commandwork!.files({ ...payload, chatPath }) as Promise<T>;
}
