import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/bridge');
const { request } = await import('@/lib/__mocks__/bridge');

const { ApprovalBar } = await import('./ApprovalBar');
const { setState } = await import('@/state/store');

import type { PermissionRequest } from '@/lib/types';
const ask = (id: number, app: NonNullable<PermissionRequest['app']>, risk?: string): PermissionRequest => ({ id, title: 'x', options: [], app, risk });

describe('approval bar', () => {
  afterEach(() => { cleanup(); setState({ permissions: [], sessionId: null }); request.mockClear(); });

  it('names the app in plain words, with no details or tool names, and answers for the whole app', () => {
    setState({ sessionId: 'chat1', permissions: [
      ask(1, { key: 'app:notion', name: 'notion', type: 'connector' as const }),
      ask(2, { key: 'app:files', name: 'Files', type: 'files' as const }, 'outside-workspace'),
    ] });
    render(<ApprovalBar />);
    expect(screen.getByText('Notion')).toBeTruthy();
    expect(screen.getByText('Wants to use Notion.')).toBeTruthy();
    expect(screen.getByText('1 of 2')).toBeTruthy();
    expect(screen.queryByText(/details/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Always allow' }));
    expect(request).toHaveBeenCalledWith('permission', { chatId: 'chat1', id: 1, optionId: 'always' });
  });

  it('says plainly why a risky change asks', () => {
    setState({ sessionId: 'chat1', permissions: [ask(2, { key: 'app:files', name: 'Files', type: 'files' as const }, 'outside-workspace')] });
    render(<ApprovalBar />);
    expect(screen.getByText("Wants to change files outside this chat's folder.")).toBeTruthy();
    for (const name of ['Allow for this chat', 'Always allow', 'Reject']) expect(screen.getByRole('button', { name })).toBeTruthy();
  });

  it('asks for a task\'s access in one plain line', () => {
    setState({ sessionId: 'chat1', permissions: [{ id: -1, title: 'x', options: [], kind: 'access',
      app: { key: 'access', name: 'CommandWork', type: 'access' }, access: { apps: ['gmail'], folders: ['C:\\Users\\me\\Downloads'] } }] });
    render(<ApprovalBar />);
    expect(screen.getByText('Use Gmail and your Downloads folder for this task?')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Always allow' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    expect(request).toHaveBeenCalledWith('permission', { chatId: 'chat1', id: -1, optionId: 'chat' });
  });
});
