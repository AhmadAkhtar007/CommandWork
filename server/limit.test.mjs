import test from 'node:test';
import assert from 'node:assert/strict';
import { usageLimitMessage } from './controller.mjs';

test('usage-limit errors read as plain words with the reset time', () => {
  const later = new Date(); later.setHours(23, 59, 0, 0);
  assert.match(usageLimitMessage({ window: 'five_hour', resetsAt: later.toISOString() }), /^You've reached your 5-hour usage limit\. It resets at .+\.$/);
  const nextWeek = new Date(Date.now() + 3 * 864e5);
  assert.match(usageLimitMessage({ window: 'weekly', resetsAt: nextWeek.toISOString() }), /weekly usage limit\. It resets on \w+ at /);
  assert.equal(usageLimitMessage({}), "You've reached your usage limit.");
});
