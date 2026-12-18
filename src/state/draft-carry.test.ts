import { expect, it, vi } from 'vitest';
import { readDraft, writeDraft } from '@/lib/chat-draft';

// What you type while a new chat is starting belongs to that chat once it has started.
vi.mock('@/lib/bridge');
const { request } = await import('@/lib/__mocks__/bridge');
const { prepareDraftSession } = await import('./chat-lifecycle');
const { currentThreadKey } = await import('./sending');
const { getState, setState } = await import('./store');

it('a half-written follow-up, queued message and excerpts move with a new chat when it starts', async () => {
  setState({ phase: 'connected', cwd: 'C:\\Chats', defaultCwd: 'C:\\Chats', sessionId: null, newDraft: 'general', items: [], queues: {}, references: {} });
  const draftKey = currentThreadKey();
  let started!: () => void;
  request.mockImplementation(async (action: string) => {
    if (action === 'chat:start') {
      await new Promise<void>(resolve => { started = resolve; });
      return { sessionId: 's1', cwd: 'C:\\Chats', configOptions: [], modes: null };
    }
    return {};
  });
  const starting = prepareDraftSession();
  // "Starting chat" is on screen: you keep typing.
  writeDraft(draftKey, { ...readDraft(draftKey), text: 'and make it shorter' });
  const excerpt = [{ id: 'r1', title: 'Old chat', excerpts: [] }];
  setState(s => ({ references: { ...s.references, [draftKey]: excerpt }, queues: { ...s.queues, [draftKey]: { text: 'queued', files: [], references: [], automatic: true } } }));
  await vi.waitFor(() => expect(started).toBeDefined());
  started();
  await starting;
  // The chat's own key, once Command Code has given it an id.
  const chatKey = JSON.stringify(['C:\\Chats', 's1']);
  expect(readDraft(chatKey).text).toBe('and make it shorter');
  expect(readDraft(draftKey).text).toBe('');
  expect(getState().references[chatKey]).toEqual(excerpt);
  expect(getState().queues[chatKey]?.text).toBe('queued');
  expect(getState().queues[draftKey]).toBeUndefined();
});
