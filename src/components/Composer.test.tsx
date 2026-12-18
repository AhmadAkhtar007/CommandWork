import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getState, setState } from '@/state/store';
import type { Item } from '@/lib/types';

window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as never;
vi.mock('@/lib/bridge');
const { request } = await import('@/lib/__mocks__/bridge');
const { Composer } = await import('./Composer');
const { newSession, openWorkspaceThread } = await import('@/state/actions');
const { chatNeedsApproval } = await import('@/state/store');

const box = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;

describe('composer placeholder', () => {
  afterEach(cleanup);
  beforeEach(() => {
    localStorage.clear();
    request.mockReset();
    request.mockImplementation(async (action: string) => (action === 'suggest' ? { text: 'Add the product name' } : {}));
    setState({ newDraft: undefined, sessionId: 's1', items: [], running: false, phase: 'connected', permissions: [], plan: [], artifacts: [] });
  });

  it('shows an example before the first message, and Tab takes it', () => {
    render(<Composer />);
    fireEvent.focus(box());
    const example = box().placeholder;
    expect(example).toMatch(/…$/);
    fireEvent.keyDown(box(), { key: 'Tab' });
    expect(box().value).toBe(example.replace(/…$/, ' '));
  });

  const exchange = [
    { id: 'u1', kind: 'user', text: 'Write a launch post' },
    { id: 'a1', kind: 'assistant', text: 'Here is a draft.' },
  ] as Item[];

  it('suggests the next message after a live reply, and Tab takes it', async () => {
    act(() => setState({ items: exchange.slice(0, 1), running: true }));
    render(<Composer />);
    act(() => setState({ items: exchange, running: false }));
    await waitFor(() => expect(box().placeholder).toBe('Add the product name'));
    expect(request).toHaveBeenCalledWith('suggest', { user: 'Write a launch post', reply: 'Here is a draft.' });
    fireEvent.keyDown(box(), { key: 'Tab' });
    expect(box().value).toBe('Add the product name');
  });

  it('asks for no suggestion when a past chat is opened', async () => {
    act(() => setState({ items: exchange }));
    render(<Composer />);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(box().placeholder).toBe('Reply…');
    expect(request).not.toHaveBeenCalledWith('suggest', expect.anything());
  });

  it('shows a past-chat message at once, and gives it back if the chat cannot start', async () => {
    let fail!: (error: Error) => void;
    request.mockImplementation((action: string) => action === 'chat:select' ? new Promise((_, reject) => { fail = reject; }) : Promise.resolve({}));
    act(() => setState({ items: exchange, cwd: 'C:\\work' }));
    render(<Composer />);
    fireEvent.change(box(), { target: { value: 'Make it shorter' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    await waitFor(() => expect(screen.queryByText('Reconnecting…')).toBeNull());
    await waitFor(() => expect(getState().items.at(-1)).toMatchObject({ kind: 'user', text: 'Make it shorter' }));
    expect(getState().running).toBe(true);
    act(() => fail(new Error('offline')));
    await waitFor(() => expect(box().value).toBe('Make it shorter'));
    expect(getState().items).toHaveLength(2);
    expect(getState().running).toBe(false);
  });

  it('another chat opens while one is starting, and the message still goes to the chat it was written in', async () => {
    let started!: (state: unknown) => void;
    request.mockImplementation((action: string, body?: { sessionId?: string }) => {
      if (action === 'chat:select') return Promise.resolve(null);
      if (action === 'chat:open' && body?.sessionId === 's1') return new Promise(resolve => { started = resolve; });
      if (action === 'chat:open') return Promise.resolve({ sessionId: 's2', cwd: 'C:\\work', configOptions: [] });
      if (action === 'thread:history') return Promise.resolve({ items: [{ id: 'h1', kind: 'user', text: 'Older chat' }] });
      if (action === 'get-workspace-overview') return Promise.resolve({ projects: [], threads: [{ id: 's1', projectPath: 'C:\\work' }] });
      if (action === 'prompt') return Promise.resolve({ stopReason: 'end_turn' });
      return Promise.resolve({});
    });
    act(() => setState({ items: exchange, cwd: 'C:\\work', sessionId: 's1' }));
    render(<Composer />);
    fireEvent.change(box(), { target: { value: 'Try again now' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    await waitFor(() => expect(getState().phase).toBe('connecting'));
    await act(() => openWorkspaceThread('C:\\work', 's2', 'Other chat'));
    expect(getState().sessionId).toBe('s2');
    await act(async () => started({ sessionId: 's1', cwd: 'C:\\work', configOptions: [] }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('prompt', expect.objectContaining({ chatId: 's1', text: 'Try again now' })));
    expect(getState().sessionId).toBe('s2');
    // Let the finished reply settle before the next test resets the app state.
    await act(() => new Promise(resolve => setTimeout(resolve, 50)));
  });

  it('a new chat can be started while another starts, and keeps the screen', async () => {
    let started!: (state: unknown) => void;
    request.mockImplementation((action: string) => {
      if (action === 'chat:start') return new Promise(resolve => { started = resolve; });
      if (action === 'get-workspace-overview') return Promise.resolve({ projects: [], threads: [] });
      if (action === 'prompt') return Promise.resolve({ stopReason: 'end_turn' });
      return Promise.resolve({});
    });
    act(() => setState({ items: [], sessionId: null, newDraft: 'general', defaultCwd: 'C:\\chats', cwd: 'C:\\chats' }));
    render(<Composer />);
    fireEvent.change(box(), { target: { value: 'First task' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    await waitFor(() => expect(getState().phase).toBe('connecting'));
    await act(() => newSession());
    expect(getState()).toMatchObject({ newDraft: 'general', sessionId: null, phase: 'connected', items: [] });
    await act(async () => started({ sessionId: 'n1', cwd: 'C:\\chats', configOptions: [] }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('prompt', expect.objectContaining({ chatId: 'n1', text: 'First task' })));
    expect(getState()).toMatchObject({ newDraft: 'general', sessionId: null, items: [] });
    await act(() => new Promise(resolve => setTimeout(resolve, 50)));
  });

  it('an approval waiting in a chat that is off screen shows on that chat', () => {
    act(() => setState({ newDraft: undefined, sessionId: 'a', permissions: [{ id: 1, title: 'x', options: [] }] }));
    act(() => setState({ sessionId: 'b', permissions: [] }));
    expect(chatNeedsApproval('a')).toBe(true);
    expect(chatNeedsApproval('b')).toBe(false);
  });

  it('shows Reply… while a reply is running', () => {
    act(() => setState({ running: true, items: [{ id: 'u1', kind: 'user', text: 'Hi' }] as Item[] }));
    render(<Composer />);
    expect(box().placeholder).toBe('Reply…');
    expect(request).not.toHaveBeenCalledWith('suggest', expect.anything());
  });
});
