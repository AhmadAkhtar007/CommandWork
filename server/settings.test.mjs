import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlocked } from './app-settings.mjs';
import { summarize } from './usage-log.mjs';
import { createDesktopUse } from './desktop-use/index.mjs';

test('blocked apps match by app name or window title, ignoring case and .exe', () => {
  assert.equal(isBlocked({ app: 'OUTLOOK', title: 'Inbox' }, ['outlook.exe']), true);
  assert.equal(isBlocked({ app: 'winword', title: 'Budget.docx - Word' }, ['Word']), true);
  assert.equal(isBlocked({ app: 'notepad', title: 'notes.txt' }, ['Outlook']), false);
});

test('blocked windows are hidden from the agent', { skip: process.platform !== 'win32' }, async () => {
  const driver = { windows: async () => [{ id: 'a', app: 'outlook', title: 'Inbox' }, { id: 'b', app: 'notepad', title: 'notes' }], close: async () => {} };
  const desktop = createDesktopUse({ driver, blocked: window => window.app === 'outlook' });
  assert.deepEqual((await desktop.listWindows()).map(item => item.id), ['b']);
});

test('usage is summed per day, by model and by project, for the last 30 days only', () => {
  const now = new Date(2026, 11, 17, 15).getTime();
  const day = 86_400_000;
  const stats = summarize([
    { at: now - 1000, model: 'Fable', project: 'Pitch', tokens: 100, ms: 60_000, files: 1 },
    { at: now - 2000, model: 'Haiku', project: '', tokens: 50, ms: 30_000, files: 0 },
    { at: now - day, model: 'Fable', project: 'Pitch', tokens: 10, ms: 1000, files: 2 },
    { at: now - 40 * day, model: 'Fable', project: 'Old', tokens: 999, ms: 1, files: 9 },
  ], { now });
  assert.equal(stats.series.length, 30);
  assert.deepEqual(stats.totals, { tasks: 3, tokens: 160, ms: 91_000, files: 3 });
  assert.deepEqual(stats.series.at(-1).byModel, { Fable: 100, Haiku: 50 });
  assert.deepEqual(stats.series.at(-1).byProject, { Pitch: 100, Chats: 50 });
  assert.deepEqual(stats.series.at(-2).byModel, { Fable: 10 });
});
