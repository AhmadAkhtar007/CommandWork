import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { INDEX_LIMIT, forgetMemory, listMemory, readIndex, readMemory, saveMemory, searchChats } from './memory.mjs';
import { tasteFiles } from './work-projects.mjs';

test('a topic is one index line; saving it again replaces the line, and detail stays out of the index', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cw-memory-'));
  assert.equal(await saveMemory(dir, { topic: 'invoicing', summary: 'Invoices on the 15th', detail: 'Net 30 for Acme.' }), 'saved');
  assert.equal(await saveMemory(dir, { topic: 'invoicing', summary: 'Invoices on the 1st' }), 'updated');
  assert.equal(await readIndex(dir), '- [invoicing] Invoices on the 1st\n');
  assert.match(await readMemory(dir, 'invoicing'), /Invoices on the 1st\n\nNet 30 for Acme\./);
  assert.deepEqual((await listMemory(dir)).map(item => item.topic), ['invoicing']);
  assert.equal(await forgetMemory(dir, 'invoicing'), true);
  assert.equal(await readIndex(dir), '');
  await assert.rejects(readFile(path.join(dir, 'invoicing.md')));
});

test('the index never passes its cap, and bad input is refused', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cw-memory-'));
  let refused;
  for (let i = 0; i < 100 && !refused; i++) {
    try { await saveMemory(dir, { topic: 'topic-' + i, summary: 'x'.repeat(190) }); } catch (error) { refused = error; }
  }
  assert.match(refused.message, /Memory is full/);
  assert.ok((await readIndex(dir)).length <= INDEX_LIMIT);
  await assert.rejects(saveMemory(dir, { topic: 'Bad Topic!', summary: 'x' }), /slug/);
  await assert.rejects(saveMemory(null, { topic: 'a', summary: 'x' }), /global scope/);
});

test('past chats are searched newest first and come back as short excerpts', async () => {
  const chats = { a: [{ kind: 'user', text: 'We decided to drop the Pro pricing tier.' }], b: [{ kind: 'assistant', text: 'Unrelated reply.' }] };
  const found = await searchChats([{ id: 'a', title: 'Pricing', updatedAt: 1 }, { id: 'b', title: 'Other', updatedAt: 2 }],
    'pro pricing', { history: async id => ({ items: chats[id] }) });
  assert.deepEqual(found.map(item => item.chat), ['Pricing']);
  assert.equal(found[0].who, 'You');
});

test('projects share memory unless switched to project only', () => {
  assert.deepEqual(tasteFiles({ id: 'p1' }).memory, { projectId: 'p1', shared: true });
  assert.equal(tasteFiles({ id: 'p1', memoryShared: false }).memory.shared, false);
});
