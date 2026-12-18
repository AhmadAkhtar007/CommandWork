import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setState } from '@/state/store';
import { notifyOn, startupChat, suggestNext } from '@/lib/preferences';
import { Settings } from './Settings';

describe('Settings', () => {
  afterEach(cleanup);
  beforeEach(() => { localStorage.clear(); setState({ configOptions: [], overview: null }); });

  it('lists the sections a knowledge worker needs, and search filters them', () => {
    render(<Settings close={() => {}} />);
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    for (const name of ['General', 'Assistant', 'Computer control', 'Notifications', 'Usage', 'Data']) expect(nav.textContent).toContain(name);
    fireEvent.change(screen.getByLabelText('Search settings'), { target: { value: 'blocked' } });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Computer control');
  });

  it('saves startup, suggestion and notification choices where the app reads them', () => {
    const { unmount } = render(<Settings close={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Last chat' }));
    expect(startupChat()).toBe('last');
    unmount();
    render(<Settings close={() => {}} initialSection="Assistant" />);
    fireEvent.click(screen.getByRole('switch', { name: 'Suggest your next message' }));
    expect(suggestNext()).toBe(false);
    cleanup();
    render(<Settings close={() => {}} initialSection="Notifications" />);
    fireEvent.click(screen.getByRole('switch', { name: 'A task finishes' }));
    expect(notifyOn('done')).toBe(false);
    expect(notifyOn('approval')).toBe(true);
  });
});
