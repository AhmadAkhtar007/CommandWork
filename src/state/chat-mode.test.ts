import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/bridge');
const { request } = await import('@/lib/__mocks__/bridge');
const { prepareDraftSession } = await import('./chat-lifecycle');
const { getState, setState } = await import('./store');

const availableModes = [{ id: 'default', name: 'Copilot' }, { id: 'bypass', name: 'Autopilot' }];
const start = async (currentModeId: string) => {
  setState({ phase: 'connected', cwd: 'C:\\Chats', defaultCwd: 'C:\\Chats', sessionId: null, newDraft: 'general', items: [], queues: {}, references: {}, modes: { currentModeId, availableModes } });
  // Command Code itself may be set to never ask; the chat's own choice must win.
  request.mockImplementation(async (action: string) => action === 'chat:start'
    ? { sessionId: 's1', cwd: 'C:\\Chats', configOptions: [], modes: { currentModeId: currentModeId === 'default' ? 'bypass' : 'default', availableModes } } : {});
  await prepareDraftSession();
};

beforeEach(() => request.mockClear());

it('the app opens in Copilot', () => {
  expect(getState().modes?.currentModeId).toBe('default');
});

it.each(['default', 'bypass'])('a chat started in %s runs in it and keeps it for next time', async mode => {
  await start(mode);
  expect(request).toHaveBeenCalledWith('setMode', { chatId: 's1', modeId: mode });
  expect(request).toHaveBeenCalledWith('thread:prefs', expect.objectContaining({ sessionId: 's1', mode }));
});
