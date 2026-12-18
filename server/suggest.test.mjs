import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSuggestion, createSuggester } from './suggest.mjs';

test('suggestions are one short line without quotes', () => {
  assert.equal(cleanSuggestion('"Add a product name and rewrite it"\nextra'), 'Add a product name and rewrite it');
  assert.equal(cleanSuggestion('NONE'), '');
  assert.equal(cleanSuggestion(''), '');
  assert.equal(cleanSuggestion('x'.repeat(120)), '');
});

/** A stand-in session that answers each prompt after its own delay. */
function fakeSession(delays) {
  let made = 0;
  return class {
    constructor() { this.delay = delays[made++]; this.listeners = []; }
    async connect() {}
    on(_event, listener) { this.listeners.push(listener); }
    async prompt(text) {
      await new Promise(resolve => setTimeout(resolve, this.delay));
      const { reply } = JSON.parse(text);
      for (const listener of this.listeners) listener({ sessionUpdate: 'agent_message_chunk', content: { text: 'Next after ' + reply } });
      return { stopReason: 'end_turn' };
    }
    close() { this.closed = true; }
  };
}

test('a slow, older suggestion never replaces a newer one', async () => {
  const suggest = createSuggester({ Session: fakeSession([60, 5]) });
  const [older, newer] = await Promise.all([
    suggest({ user: 'a', reply: 'first' }),
    suggest({ user: 'b', reply: 'second' }),
  ]);
  assert.equal(older.text, '');
  assert.equal(newer.text, 'Next after second');
});

test('an empty reply asks for nothing', async () => {
  const suggest = createSuggester({ Session: fakeSession([0]) });
  assert.deepEqual(await suggest({ user: 'a', reply: '  ' }), { text: '' });
});
