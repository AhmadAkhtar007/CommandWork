import { describe, expect, it } from 'vitest';
import { pace } from './usage';

const hour = 3_600_000;
const now = new Date(2026, 11, 17, 12).getTime();

describe('pace', () => {
  it('warns when the limit runs out before it resets', () => {
    // 3 of 5 hours gone, 90% used: out in 20 minutes, reset in 2 hours.
    const result = pace({ name: '5-hour', used: 90, cap: 100, resetsAt: now + 2 * hour }, now)!;
    expect(result.elapsed).toBeCloseTo(0.6);
    expect(result.passed).toBe('3 hr 0 min of 5 hr');
    expect(result.runsOut).toMatch(/^At this pace you'll run out around .+, before the .+ reset\.$/);
  });

  it('stays quiet when on track, too early, or already out', () => {
    expect(pace({ name: '5-hour', used: 40, cap: 100, resetsAt: now + 2 * hour }, now)!.runsOut).toBeUndefined();
    expect(pace({ name: 'Weekly', used: 20, cap: 100, resetsAt: now + 167 * hour }, now)!.runsOut).toBeUndefined();
    expect(pace({ name: '5-hour', used: 100, cap: 100, resetsAt: now + hour }, now)!.runsOut).toBeUndefined();
  });

  it('names the day for a weekly limit', () => {
    // Day 2 of 7, 50% used: runs out on day 4.
    const result = pace({ name: 'Weekly', used: 50, cap: 100, resetsAt: now + 5 * 24 * hour }, now)!;
    expect(result.passed).toBe('day 2 of 7');
    expect(result.runsOut).toMatch(/^At this pace you'll run out \w+ (morning|afternoon|evening|night), before/);
  });
});
