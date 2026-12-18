/** Answering the approvals a chat asks for. */
import { request } from '@/lib/bridge';
import { errorMessage } from '@/lib/utils';
import { getState, inChat, setState } from './store';
import { pushNotice } from './chat-events';

export async function respondPermission(id: number, choice: 'chat' | 'always' | 'reject') {
  const chatId = getState().sessionId;
  if (!chatId) return;
  try {
    await request('permission', { chatId, id, optionId: choice });
  } catch (error) {
    inChat(chatId, () => pushNotice(errorMessage(error), 'error'));
  } finally {
    inChat(chatId, () => setState((s) => ({ permissions: s.permissions.filter((item) => item.id !== id) })));
  }
}

