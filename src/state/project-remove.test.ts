import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceOverview } from '@/lib/types';

// Removing a project takes it out of the sidebar for good, even the one you are in.
vi.mock('@/lib/bridge');
const { request } = await import('@/lib/__mocks__/bridge');
const { removeProject } = await import('./chat-lifecycle');
const { getState, setState } = await import('./store');

describe('remove a project', () => {
  let projects: { id: string; name: string; path: string }[];
  beforeEach(() => {
    projects = [{ id: 'q4', name: 'Q4', path: 'C:\\Work\\Q4' }];
    request.mockReset();
    request.mockImplementation(async (action: string, payload?: { id: string }) => {
      if (action === 'project:remove') projects = projects.filter(item => item.id !== payload?.id);
      if (action === 'get-workspace-overview') return { user: {}, projects, threads: [], defaultWorkspacePath: 'C:\\Chats' } as unknown as WorkspaceOverview;
      return {};
    });
    localStorage.setItem('commandwork_recent_projects', JSON.stringify(['C:\\Work\\Q4\\']));
    setState({ phase: 'connected', cwd: 'C:\\Work\\Q4', defaultCwd: 'C:\\Chats', sessionId: null, newDraft: 'project' });
  });

  it('leaves the folder you were in, forgets it as recent, and moves you to a new general chat', async () => {
    await removeProject('q4', 'C:\\Work\\Q4');
    expect(getState().cwd).toBe('C:\\Chats');
    expect(getState().newDraft).toBe('general');
    expect(JSON.parse(localStorage.getItem('commandwork_recent_projects')!)).toEqual([]);
    expect(getState().overview?.projects).toEqual([]);
  });

  it('removing another project leaves your chat alone', async () => {
    setState({ cwd: 'C:\\Chats', newDraft: undefined, sessionId: 's1' });
    await removeProject('q4', 'C:\\Work\\Q4');
    expect(getState().sessionId).toBe('s1');
  });
});
