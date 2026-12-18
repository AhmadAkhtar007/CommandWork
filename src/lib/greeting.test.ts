import { describe, expect, it } from 'vitest';
import { pickGreeting, withName } from './greeting';

const at = (iso: string) => new Date(iso);

describe('pickGreeting', () => {
  it('fits the time of day and never repeats the previous lines', () => {
    const night = at('2026-12-16T23:30:00');
    const first = pickGreeting(night, undefined, () => 0);
    expect(first.title).toBe('Still up{name}?');
    const next = pickGreeting(night, first, () => 0);
    expect(next.title).not.toBe(first.title);
    expect(next.subtitle).not.toBe(first.subtitle);
  });

  it('adds day-of-week lines', () => {
    expect(pickGreeting(at('2026-12-18T14:00:00'), undefined, () => 0.99).title).toBe('Happy Friday{name}');
    expect(pickGreeting(at('2026-12-14T09:00:00'), undefined, () => 0.99).title).toBe('Fresh week{name}');
  });

  it('places the name, or leaves it out', () => {
    expect(withName('Still up{name}?', 'Sam')).toBe('Still up, Sam?');
    expect(withName('Morning{name}')).toBe('Morning');
  });
});
