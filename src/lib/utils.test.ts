import { describe, expect, it } from 'vitest';
import { chatTitle, errorMessage, relativeAge } from './utils';

const now = Date.UTC(2026, 0, 1);
const minute = 60_000, hour = 60 * minute, day = 24 * hour;
const ago = (ms: number) => relativeAge(now - ms, now);

describe('relativeAge', () => {
  it('switches unit as each boundary is crossed', () => {
    expect([30_000, minute, 59 * minute, hour, 23 * hour, day, 6 * day, 7 * day, 29 * day, 30 * day, 364 * day, 365 * day].map(ago))
      .toEqual(['now', '1m', '59m', '1h', '23h', '1d', '6d', '1w', '4w', '1mo', '11mo', '1y']);
  });
});

describe('chatTitle', () => {
  it('prefers a rename, then the live title, then the saved one, then the first prompt', () => {
    expect(chatTitle({ title: 'Mine', customTitle: true }, 'Live')).toBe('Mine');
    expect(chatTitle({ title: 'Saved' }, 'Live')).toBe('Live');
    expect(chatTitle({ title: 'Saved' })).toBe('Saved');
    expect(chatTitle(undefined, undefined, 'Write the report')).toBe('Write the report');
  });
});

describe('errorMessage', () => {
  it('drops the Electron IPC wrapper', () => {
    expect(errorMessage(new Error("Error invoking remote method 'commandwork:files': Error: This project is unavailable.")))
      .toBe('This project is unavailable.');
  });
});
