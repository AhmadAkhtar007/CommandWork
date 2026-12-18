import type { ConversationReference } from '@/lib/types';
import type { Picture } from '@/lib/pictures';
import { prepareDraftSession } from './chat-lifecycle';
import { currentThreadKey, send } from './sending';
import { getState, setState } from './store';

/** What the composer hands over when you press Enter. */
export interface OutgoingMessage { text: string; files: string[]; staged: string[]; references: ConversationReference[]; images: Picture[] }

/**
 * Sends a message written in the chat `key`. It shows at once, the chat starts if it is new, attached files move
 * into the chat's folder, and the message goes to that chat even if you open another meanwhile.
 * Returns false when it could not be sent, so the composer can give your draft back.
 */
export async function sendMessage(key: string, message: OutgoingMessage): Promise<boolean> {
  if (currentThreadKey(getState()) !== key) throw new Error('The active conversation changed.');
  // The transcript says "Starting chat" while the session comes up.
  const optimisticId = 'optimistic-' + Date.now();
  setState(current => ({ items: [...current.items, { id: optimisticId, kind: 'user', text: message.text, references: message.references }], running: true }));
  let started = false;
  try {
    const chat = await prepareDraftSession();
    if (!chat) return false;
    const paths = message.files.length ? await window.commandwork!.stageAttachments(message.files, chat.cwd) : [];
    started = true;
    void send(message.text, [...message.staged, ...paths], message.references, { skipUserItem: true, images: message.images, chat });
    return true;
  } finally {
    if (!started) setState(current => ({ items: current.items.filter(item => item.id !== optimisticId), running: false }));
  }
}
