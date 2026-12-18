import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceOverview } from '@/lib/types';

// Deleting a chat: gone from the lists at once, files removed after the Undo window, Undo brings it back.
vi.mock('@/lib/bridge');
const { request } = await import('@/lib/__mocks__/bridge');
const { deleteChat, undoDelete, UNDO_MS } = await import('./chat-delete');
const { getState, setState } = await import('./store');

const thread = (id: string) => ({ id, title: id, projectPath: 'C:/work', updatedAt: 1 });
let saved: WorkspaceOverview;
const ids = () => getState().overview?.threads.map(item => item.id);

describe('delete chat with undo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    saved = { user: { name: 'A' }, projects: [], threads: [thread('a'), thread('b')] } as unknown as WorkspaceOverview;
    request.mockReset();
    request.mockImplementation(async (action: string, payload?: { sessionId: string }) => {
      if (action === 'thread:delete') saved = { ...saved, threads: saved.threads.filter(item => item.id !== payload?.sessionId) };
      if (action === 'get-workspace-overview') return structuredClone(saved);
      return {};
    });
    setState({ overview: structuredClone(saved), sessionId: 'other', deletedChat: undefined });
  });
  afterEach(() => vi.useRealTimers());

  it('hides the chat at once and removes its files when the toast goes', async () => {
    const done = vi.fn();
    deleteChat('C:/work', 'a', done);
    expect(ids()).toEqual(['b']);
    expect(getState().deletedChat?.id).toBe('a');
    expect(request).not.toHaveBeenCalledWith('thread:delete', expect.anything());
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(request).toHaveBeenCalledWith('thread:delete', { projectPath: 'C:/work', sessionId: 'a' });
    expect(done).toHaveBeenCalledWith();
    expect(getState().deletedChat).toBeUndefined();
    expect(ids()).toEqual(['b']);
  });

  it('Undo brings it back and nothing is deleted', async () => {
    deleteChat('C:/work', 'a');
    undoDelete();
    expect(ids()?.sort()).toEqual(['a', 'b']);
    expect(getState().deletedChat).toBeUndefined();
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(request).not.toHaveBeenCalledWith('thread:delete', expect.anything());
  });

  it('a list refresh during the Undo window keeps it hidden', async () => {
    deleteChat('C:/work', 'a');
    const { refreshOverview } = await import('./chat-lifecycle');
    await refreshOverview();
    expect(ids()).toEqual(['b']);
  });

  it('deleting a second chat finishes the first right away', async () => {
    deleteChat('C:/work', 'a');
    deleteChat('C:/work', 'b');
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledWith('thread:delete', { projectPath: 'C:/work', sessionId: 'a' });
    expect(getState().deletedChat?.id).toBe('b');
  });

  it('a failed delete reports why', async () => {
    request.mockImplementation(async (action: string) => {
      if (action === 'thread:delete') throw new Error('locked');
      return action === 'get-workspace-overview' ? structuredClone(saved) : {};
    });
    const done = vi.fn();
    deleteChat('C:/work', 'a', done);
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(done).toHaveBeenCalledWith(expect.any(String));
    expect(ids()?.sort()).toEqual(['a', 'b']);
  });
});
