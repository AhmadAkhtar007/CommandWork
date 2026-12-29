import { act, cleanup, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { setState } from '@/state/store';
import { Markdown } from './Markdown';
import { Transcript } from './Transcript';

const parsed = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/sources', async original => {
  const actual = await original<typeof import('@/lib/sources')>();
  return { ...actual, splitSources: (text: string) => { parsed.push(text); return actual.splitSources(text); } };
});

beforeEach(() => { cleanup(); parsed.length = 0; });

it('formats only the answer being written, not the earlier ones, as a reply streams in', () => {
  const items = (reply: string) => [
    { id: 'u1', kind: 'user', text: 'First question' },
    { id: 'a1', kind: 'assistant', text: 'An earlier answer.' },
    { id: 'u2', kind: 'user', text: 'Second question' },
    { id: 'a2', kind: 'assistant', text: reply },
  ];
  setState({ sessionId: 's1', running: true, items: items('Hel') as never });
  render(<Transcript />);
  parsed.length = 0;
  act(() => setState({ items: items('Hello there') as never }));
  expect(screen.getByText('Hello there')).toBeInTheDocument();
  expect(parsed).toContain('Hello there');
  expect(parsed).not.toContain('An earlier answer.');
});

it('keeps a finished code block and link in place while more text arrives after them', () => {
  const start = '[Docs](https://example.com)\n\n```\nconst a = 1;\n```\n\n';
  const { container, rerender } = render(<Markdown text={`${start}Mo`} />);
  const block = container.querySelector('pre');
  const link = screen.getByRole('link', { name: 'Docs' });
  rerender(<Markdown text={`${start}More text`} />);
  expect(screen.getByText('More text')).toBeInTheDocument();
  expect(container.querySelector('pre')).toBe(block);
  expect(screen.getByRole('link', { name: 'Docs' })).toBe(link);
});
