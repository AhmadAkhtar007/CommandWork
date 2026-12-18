import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// "Always allowed" lists apps in plain words, never raw tool names, and revokes an app's tools together.
let saved = ['mcp__commandwork_desktop__desktop_action', 'mcp__commandwork_desktop__desktop_launch', 'mcp__commandwork_browser__browser_click', 'app:files'];
vi.mock('@/lib/bridge');
const { request } = await import('@/lib/__mocks__/bridge');
request.mockImplementation(async (action: string, payload?: { key: string }) => {
  if (action === 'approvals:revoke') saved = saved.filter(key => key !== payload?.key);
  if (action === 'approvals:list' || action === 'approvals:revoke') return saved;
  if (action === 'computer:settings') return { browser: true, desktop: true, blockedApps: [] };
  return {};
});
const { ComputerControlSection } = await import('./ComputerControl');

describe('always allowed', () => {
  afterEach(cleanup);
  it('shows each app once by name and revokes all its tools', async () => {
    render(<ComputerControlSection fail={() => {}} />);
    for (const name of ['Desktop apps', 'Browser', 'Files']) expect(await screen.findByRole('button', { name: `Revoke ${name}` })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Revoke/ })).toHaveLength(3);
    expect(screen.queryByText(/mcp__/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Revoke Desktop apps' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Revoke Desktop apps' })).not.toBeInTheDocument());
    expect(saved).toEqual(['mcp__commandwork_browser__browser_click', 'app:files']);
  });
});
