import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserState } from '@/lib/bridge';
import { getState, setState } from '@/state/store';

// The panel as you use it: tabs, files and the browser, with the desktop app's bridge faked.
vi.mock('@/lib/bridge');
const { Workspace } = await import('./Workspace');

const blank: BrowserState = { targetId: '', url: '', loading: false, error: '', tabs: [], agentTabId: '' };
let browserState: BrowserState;
let pushBrowser: (state: BrowserState) => void;
let files: Record<string, string>;
const browser = vi.fn();
const fileCalls = vi.fn();

function install() {
  window.commandwork = {
    browser: async (payload: unknown) => {
      browser(payload);
      const action = (payload as { action: string }).action;
      if (action === 'state') return browserState;
      if (action === 'newTab') return 't-new';
      if (action === 'snapshot') return '';
      return undefined;
    },
    onBrowser: (receive: (state: BrowserState) => void) => { pushBrowser = receive; return () => {}; },
    files: async (payload: unknown) => {
      fileCalls(payload);
      const { action, file } = payload as { action: string; file?: string };
      if (action === 'list') return Object.keys(files).map(name => ({ name, path: name, directory: false }));
      if (action === 'read') return { type: 'text', content: files[file!] };
      return { ok: true };
    },
  } as unknown as NonNullable<typeof window.commandwork>;
}

const start = (cwd = 'C:\\work', sessionId = 's1') =>
  setState({ cwd, sessionId, newDraft: undefined, defaultCwd: 'C:\\chats', phase: 'connected', running: false, items: [], artifacts: [], workspaceOpen: true, references: {} });

const strip = () => screen.getByRole('tablist', { name: 'Panel tabs' });

describe('workspace panel', () => {
  afterEach(cleanup);
  beforeEach(() => {
    localStorage.clear();
    browser.mockReset();
    fileCalls.mockReset();
    browserState = { ...blank };
    files = { 'notes.txt': 'First draft' };
    install();
    start();
  });

  it('opened by the assistant, it shows the page it worked on, and stays there after the reply ends', async () => {
    const page = { id: 'p1', title: 'TensorFlow Playground', url: 'https://playground.tensorflow.org/' };
    // The reply was short: by the time the panel opens, the assistant has already finished with the page.
    browserState = { ...blank, targetId: 'p1', url: page.url, tabs: [page], agentTabId: '' };
    setState({ showBrowserTab: 'p1' });
    render(<Workspace />);
    await waitFor(() => expect(within(strip()).getByRole('tab', { name: /TensorFlow Playground/ })).toHaveAttribute('aria-selected', 'true'));
    expect(getState().showBrowserTab).toBeUndefined();
  });

  it('opens a file from Files, edits it inline and saves it', async () => {
    render(<Workspace />);
    fireEvent.click(screen.getByRole('button', { name: /Files/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'notes.txt' }));
    await screen.findByText('First draft');
    fireEvent.click(screen.getByRole('button', { name: 'Edit file inline' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'File editor' }), { target: { value: 'Second draft' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/ }));
    await waitFor(() => expect(fileCalls).toHaveBeenCalledWith(expect.objectContaining({ action: 'write', file: 'notes.txt', content: 'Second draft' })));
    expect(screen.queryByRole('textbox', { name: 'File editor' })).not.toBeInTheDocument();
  });

  it('shows pasted text as a read-only preview', async () => {
    render(<Workspace />);
    act(() => setState({ pastedText: 'Pasted words' }));
    await screen.findByText('Pasted words');
    expect(screen.queryByRole('button', { name: 'Edit file inline' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open in default app' })).not.toBeInTheDocument();
  });

  it('a general chat lists only the files it made, never another chat\'s', async () => {
    files = { 'mine.md': '# Mine', 'theirs.md': '# Theirs' };
    start('C:\\chats', 's1');
    setState({ artifacts: [{ path: 'mine.md' }] as never });
    render(<Workspace />);
    fireEvent.click(screen.getByRole('button', { name: /Files/ }));
    await screen.findAllByText('mine.md');
    expect(screen.queryByText('theirs.md')).not.toBeInTheDocument();
  });

  it('typing an address goes there; plain words search', async () => {
    browserState = { ...blank, targetId: 't1', tabs: [{ id: 't1', title: 'Example', url: 'https://example.com/' }], url: 'https://example.com/' };
    render(<Workspace />);
    await screen.findByRole('tab', { name: /Example/ });
    fireEvent.click(within(strip()).getByRole('button', { name: 'Example' }));
    const address = await screen.findByRole('textbox', { name: 'Website address' });
    fireEvent.focus(address);
    fireEvent.change(address, { target: { value: 'commandcode.ai' } });
    fireEvent.submit(address.closest('form')!);
    expect(browser).toHaveBeenCalledWith({ action: 'navigate', url: 'https://commandcode.ai/' });
    fireEvent.focus(address);
    fireEvent.change(address, { target: { value: 'best invoicing apps' } });
    fireEvent.submit(address.closest('form')!);
    expect(browser).toHaveBeenCalledWith({ action: 'navigate', url: 'https://duckduckgo.com/?q=best%20invoicing%20apps' });
  });

  it("the agent's page is marked, takes the start screen's place, and can't be closed while it works", async () => {
    browserState = { ...blank, targetId: 'a1', agentTabId: 'a1', tabs: [{ id: 'a1', title: 'Research', url: 'https://example.com/' }], url: 'https://example.com/' };
    setState({ running: true });
    render(<Workspace />);
    const tab = await screen.findByRole('tab', { name: /Research/ });
    expect(within(tab).getByText('Agent')).toBeInTheDocument();
    expect(within(tab).getByRole('button', { name: 'Close Research' })).toBeDisabled();
    expect(screen.queryByRole('tab', { name: /New tab/ })).not.toBeInTheDocument();
  });

  it('a page that fails to load says why in plain words, and Try again reloads', async () => {
    browserState = { ...blank, targetId: 't1', tabs: [{ id: 't1', title: 'Broken', url: 'https://nope.invalid/' }], url: 'https://nope.invalid/', error: 'ERR_NAME_NOT_RESOLVED' };
    render(<Workspace />);
    fireEvent.click(within(await screen.findByRole('tab', { name: /Broken/ })).getByRole('button', { name: 'Broken' }));
    expect(await screen.findByText("Can't reach this page.")).toBeInTheDocument();
    expect(screen.getByText(/could not be found/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(browser).toHaveBeenCalledWith({ action: 'reload' });
  });

  it('while you have browser control, Resume agent hands it back', async () => {
    browserState = { ...blank, targetId: 't1', tabs: [{ id: 't1', title: 'Shop', url: 'https://shop.example/' }], url: 'https://shop.example/', handoff: true };
    render(<Workspace />);
    fireEvent.click(within(await screen.findByRole('tab', { name: /Shop/ })).getByRole('button', { name: 'Shop' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Resume agent' }));
    expect(browser).toHaveBeenCalledWith({ action: 'resumeAgent' });
  });

  it('pushed browser updates show at once', async () => {
    render(<Workspace />);
    await waitFor(() => expect(browser).toHaveBeenCalledWith({ action: 'state' }));
    await act(() => Promise.resolve());
    // The main process changed its state and pushed it; later reads return the same.
    browserState = { ...blank, targetId: 't2', tabs: [{ id: 't2', title: 'Pushed page', url: 'https://pushed.example/' }], url: 'https://pushed.example/' };
    act(() => pushBrowser(browserState));
    expect(await screen.findByRole('tab', { name: /Pushed page/ })).toBeInTheDocument();
  });

  it('each chat keeps its own tabs', async () => {
    const { rerender } = render(<Workspace />);
    fireEvent.click(screen.getByRole('button', { name: /Files/ }));
    expect(await screen.findByRole('tab', { name: /Files/ })).toHaveAttribute('aria-selected', 'true');
    act(() => start('C:\\work', 's2'));
    rerender(<Workspace />);
    expect(screen.queryByRole('tab', { name: /Files/ })).not.toBeInTheDocument();
    act(() => start('C:\\work', 's1'));
    rerender(<Workspace />);
    expect(screen.getByRole('tab', { name: /Files/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('closing the last tab closes the panel', async () => {
    render(<Workspace />);
    fireEvent.click(screen.getByRole('button', { name: 'Close New tab' }));
    expect(getState().workspaceOpen).toBe(false);
  });

  it('a new tab opens a start screen, and dragging moves tabs', async () => {
    render(<Workspace />);
    fireEvent.click(screen.getByRole('button', { name: /Files/ }));
    fireEvent.click(screen.getByRole('button', { name: 'New tab' }));
    const tabs = () => within(strip()).getAllByRole('tab').map(tab => tab.textContent);
    expect(tabs()).toEqual(['Files', 'New tab']);
    const [files, home] = within(strip()).getAllByRole('tab');
    fireEvent.dragStart(home);
    fireEvent.dragOver(files);
    fireEvent.drop(files);
    expect(tabs()).toEqual(['New tab', 'Files']);
  });
});
