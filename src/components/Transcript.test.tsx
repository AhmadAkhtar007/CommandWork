import { cleanup, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { setState } from '@/state/store';
import { NewChatIntro, Transcript } from './Transcript';

describe('CommandWork Transcript', () => {
  beforeEach(() => {
    setState({
      sessionId: null,
      newDraft: undefined,
      items: [],
      permissions: [],
      plan: [],
      artifacts: [],
      running: false,
      phase: 'connected',
    });
  });

  it('renders NewChatIntro with user first name', () => {
    setState({
      overview: {
        user: { name: 'Sam Rivera' },
        projects: [],
        threads: [],
      },
    });
    render(<NewChatIntro />);
    expect(screen.getByText(/Sam/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/\?$/);
  });

  it('renders user and assistant messages and announces running state', () => {
    setState({
      running: true,
      items: [
        { id: 'u1', kind: 'user', text: 'Summarize the report' },
        { id: 'a1', kind: 'assistant', text: 'Here is the summary.' },
      ],
    });

    render(<Transcript />);
    expect(screen.getByText('Summarize the report')).toBeInTheDocument();
    expect(screen.getByText('Here is the summary.')).toBeInTheDocument();
    expect(screen.getAllByText(/^(Starting chat|Thinking|Reasoning|Pondering|Considering|Working it out|Connecting the dots)$/).length).toBeGreaterThanOrEqual(1);
  });

  it('shows Copy once, under the final answer of a reply, not under every paragraph', () => {
    cleanup();
    setState({ sessionId: 's1', running: false, items: [
      { id: 'u1', kind: 'user', text: 'Make a brief' },
      { id: 'a1', kind: 'assistant', text: 'Looking at the notes.' },
      { id: 't1', kind: 'tool', title: 'powershell', status: 'completed', toolKind: 'execute' },
      { id: 'a2', kind: 'assistant', text: 'Here is your brief.' },
    ] as never });
    render(<Transcript />);
    expect(screen.getAllByRole('button', { name: 'Copy answer' })).toHaveLength(1);
    expect(screen.getAllByText('Ran a command')[0].closest('summary')).not.toBeNull();
  });
  it("shows the assistant's plan as a checklist with progress, ticking done steps; a one-step plan stays hidden", () => {
    cleanup();
    const step = (content: string, status: 'completed' | 'in_progress' | 'pending') => ({ content, status, priority: 'medium' as const });
    setState({ running: true, items: [{ id: 'u1', kind: 'user', text: 'Compare five tools' }],
      plan: [step('Find the tools', 'completed'), step('Compare prices', 'in_progress'), step('Make the sheet', 'pending')] });
    render(<Transcript />);
    const checklist = screen.getByRole('region', { name: 'Plan' });
    expect(within(checklist).getByText('Plan · 1 of 3 done')).toBeInTheDocument();
    expect(within(checklist).getByText('Compare prices').className).toMatch(/cw-shimmer/);
    // The current step also names what is happening in the status line.
    expect(screen.getByRole('status')).toHaveTextContent('Compare prices');
    cleanup();
    setState({ plan: [step('Answer', 'in_progress')] });
    render(<Transcript />);
    expect(screen.queryByRole('region', { name: 'Plan' })).not.toBeInTheDocument();
  });
});
