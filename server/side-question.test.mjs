import test from 'node:test';
import assert from 'node:assert/strict';
import { createSideQuestions } from './side-question.mjs';

test('a side question is a tool-less helper that knows the chat, streams its answer and is gone when closed', async () => {
  const made = [];
  class Session {
    constructor(_folder, _launch, _servers, _kind, taste) { this.taste = taste; this.prompts = []; this.listeners = []; made.push(this); }
    async connect() {}
    on(_event, listener) { this.listeners.push(listener); }
    async prompt(text) {
      this.prompts.push(JSON.parse(text));
      for (const part of ['It uses ', 'tanh.']) for (const listener of this.listeners) listener({ sessionUpdate: 'agent_message_chunk', content: { text: part } });
    }
    close() { this.closed = true; }
  }
  const side = createSideQuestions({ Session });
  const events = [];
  await side.ask({ id: 'q1', context: 'User: Open TensorFlow Playground', question: 'which activation?' }, e => events.push(e));
  await side.ask({ id: 'q1', question: 'and the dataset?' }, e => events.push(e));
  assert.equal(made.length, 1);
  assert.equal(made[0].taste.helper, 'side');
  assert.deepEqual(made[0].prompts, [{ chat: 'User: Open TensorFlow Playground', question: 'which activation?' }, { question: 'and the dataset?' }]);
  assert.equal(events.map(e => e.data.text).join(''), 'It uses tanh.It uses tanh.');
  side.close('q1');
  assert.equal(made[0].closed, true);
  await side.ask({ id: 'q1', context: '', question: 'again' }, () => {});
  assert.equal(made.length, 2);
});
