import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setState } from '@/state/store';

// The Connectors & Skills page as you use it, with Command Code's answers faked.
vi.mock('@/lib/bridge');
const { request } = await import('@/lib/__mocks__/bridge');
const { Connectors } = await import('./Connectors');

type Installed = { name: string; transport?: 'http' | 'stdio'; signIn?: string };
let installed: Installed[];
let googleSaved: boolean;
let skills: { name: string; description: string; scope: 'global' | 'bundled' }[];

function answer(action: string, payload: Record<string, string> = {}) {
  if (action === 'connectors:googleKey') return { saved: googleSaved };
  if (action === 'connectors:saveGoogleKey') { googleSaved = true; return {}; }
  if (action === 'connectors:list' || action === 'connectors:auth') return installed;
  if (action === 'connectors:add') { installed = [...installed, { name: payload.name, signIn: 'valid' }]; return installed; }
  if (action === 'connectors:remove') { installed = installed.filter(item => item.name !== payload.name); return installed; }
  if (action === 'skills:list') return skills;
  if (action === 'skills:add') { skills = [...skills, { name: 'invoices', description: 'Invoice help', scope: 'global' }]; return skills; }
  if (action === 'skills:remove') { skills = skills.filter(skill => skill.name !== payload.name); return skills; }
  return {};
}

const row = (label: string) => screen.getByText(label, { selector: 'p' }).closest('div.group') as HTMLElement;

describe('connectors and skills page', () => {
  afterEach(cleanup);
  beforeEach(() => {
    installed = [{ name: 'notion', transport: 'http', signIn: 'valid' }, { name: 'linear', transport: 'http', signIn: 'expired' }];
    googleSaved = true;
    skills = [{ name: 'pdf', description: 'Make PDFs', scope: 'bundled' }, { name: 'brand', description: 'Our voice', scope: 'global' }];
    request.mockReset();
    request.mockImplementation(async (action: string, payload?: Record<string, string>) => answer(action, payload));
    setState({ items: [], sessionId: 's1', newDraft: undefined });
  });

  it('shows the catalog by group, with what is installed and its sign-in state', async () => {
    render(<Connectors />);
    await waitFor(() => expect(within(row('Notion')).getByText('Connected')).toBeInTheDocument());
    expect(within(row('Linear')).getByText('Sign-in expired')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Google Workspace' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Installed (2)' }));
    expect(screen.queryByText('Slack', { selector: 'p' })).not.toBeInTheDocument();
    expect(screen.getByText('Notion', { selector: 'p' })).toBeInTheDocument();
  });

  it('adds a listed connector, and search narrows the list', async () => {
    render(<Connectors />);
    await screen.findByText('Connected');
    fireEvent.change(screen.getAllByRole('textbox', { name: 'Search connectors' })[0], { target: { value: 'slack' } });
    expect(screen.queryByText('Notion', { selector: 'p' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add Slack' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('connectors:add', expect.objectContaining({ name: 'slack' })));
    expect(await screen.findByText(/Setup finished/)).toBeInTheDocument();
  });

  it('signs in again, and removes from the actions menu', async () => {
    render(<Connectors />);
    await screen.findByText('Sign-in expired');
    fireEvent.click(within(row('Linear')).getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('connectors:auth', expect.objectContaining({ name: 'linear' })));
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Notion' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('connectors:remove', expect.objectContaining({ name: 'notion' })));
    expect(await screen.findByText(/Connector removed/)).toBeInTheDocument();
  });

  it('Google products ask for the one-time setup first, and saving it unlocks them', async () => {
    googleSaved = false;
    render(<Connectors />);
    expect(await screen.findByRole('heading', { name: 'Set up Google once' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add Gmail' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Client ID' }), { target: { value: 'x.apps.googleusercontent.com' } });
    fireEvent.change(screen.getByLabelText('Client secret'), { target: { value: 'secret-value' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('connectors:saveGoogleKey', { clientId: 'x.apps.googleusercontent.com', clientSecret: 'secret-value' }));
    expect(await screen.findByText(/Google is set up/)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith('connectors:add', expect.anything());
  });

  it('adds an unlisted connector by web address or as a program on this PC', async () => {
    render(<Connectors />);
    await screen.findByText('Connected');
    fireEvent.click(screen.getByRole('button', { name: 'Add integration' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'zendesk' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Address' }), { target: { value: 'https://mcp.zendesk.example/mcp' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Headers/ }), { target: { value: 'Authorization: Bearer k' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add connector' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('connectors:add', { name: 'zendesk', url: 'https://mcp.zendesk.example/mcp', headers: 'Authorization: Bearer k' }));

    fireEvent.click(screen.getByRole('button', { name: 'Add integration' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Program on this PC' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'local-tool' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Command' }), { target: { value: 'npx -y local-tool' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add connector' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('connectors:add', { name: 'local-tool', url: undefined, command: 'npx -y local-tool', env: '' }));
  });

  it('a failed change shows the reason and keeps the list current', async () => {
    render(<Connectors />);
    await screen.findByText('Connected');
    request.mockImplementation(async (action: string, payload?: Record<string, string>) => {
      if (action === 'connectors:add') throw new Error('Sign-in was cancelled.');
      return answer(action, payload);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add Slack' }));
    // The reason is put in plain words by the app's shared error wording, in its error card.
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(request).toHaveBeenLastCalledWith('connectors:list');
  });

  it('skills load when opened, install from GitHub, and only your own can be removed', async () => {
    render(<Connectors />);
    await screen.findByText('Connected');
    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));
    expect(await screen.findByText('Make PDFs')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actions for pdf' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add Skill' }));
    fireEvent.change(screen.getByPlaceholderText(/owner\/repo/), { target: { value: 'me/invoices' } });
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(await screen.findByText('Invoice help')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for brand' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByText('Our voice')).not.toBeInTheDocument());
    expect(screen.getByText('Skill removed.')).toBeInTheDocument();
  });
});
