import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Redirect app data and the home folder before the modules read them at import time.
const sandbox = await mkdtemp(path.join(os.tmpdir(), 'commandwork-data-'));
process.env.APPDATA = path.join(sandbox, 'appdata');
process.env.USERPROFILE = process.env.HOME = path.join(sandbox, 'home');
test.after(() => rm(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const { approvalKey, isApproved, isHarmless, rememberApproval } = await import('./approvals.mjs');
const { dataRoot, deleteThread, overview, registerProject, rememberThread, workspaceLocation } = await import('./work-projects.mjs');
const exists = file => access(file).then(() => true, () => false);

test('one approval per app: a connector, Files, or Programs', () => {
  assert.equal(approvalKey({ title: 'mcp__notion__notion-search' }), 'app:notion');
  assert.equal(approvalKey({ title: 'mcp__notion__notion-update-page' }), 'app:notion');
  assert.equal(approvalKey({ title: 'Edit: C:/a.md', kind: 'edit' }), 'app:files');
  assert.equal(approvalKey({ title: 'Write: C:/b.md', kind: 'edit' }), 'app:files');
  assert.equal(approvalKey({ title: 'Shell: rm -rf x', kind: 'execute' }), 'app:programs');
  assert.equal(approvalKey({}), null);
});

test("only CommandWork's own tools are allowed without asking", () => {
  for (const tool of ['mcp__commandwork_browser__browser_click', 'mcp__commandwork_desktop__desktop_action', 'mcp__commandwork_memory__memory_save']) {
    assert.equal(isApproved(approvalKey({ title: tool })), true, tool);
  }
  assert.equal(isApproved('app:files'), false);
  assert.equal(isApproved(null), false);
});

test('Copilot asks only for what Command Code marks risky; looking never asks', () => {
  const risk = kind => ({ _meta: { risk: { kind } } });
  for (const kind of ['read', 'search', 'fetch', 'think']) assert.equal(isHarmless({ toolCall: { kind }, ...risk('outside-workspace') }), true, kind);
  for (const kind of ['edit', 'execute', 'other']) assert.equal(isHarmless({ toolCall: { kind } }), true, kind);
  for (const reason of ['destructive-command', 'outside-workspace', 'ask-rule', 'permission-config']) {
    assert.equal(isHarmless({ toolCall: { kind: 'execute' }, ...risk(reason) }), false, reason);
  }
});

test('"Always allow" is remembered and saved', async () => {
  rememberApproval('app:files');
  assert.equal(isApproved('app:files'), true);
  const file = path.join(dataRoot, 'approvals.json');
  for (let i = 0; i < 50 && !(await exists(file)); i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), ['app:files']);
});

test('deleting a chat removes its transcript, checkpoints, metadata and file history', async () => {
  const cwd = await mkdtemp(path.join(sandbox, 'project-'));
  const project = await registerProject(cwd);
  await rememberThread(project, 'chat1', 'Brief');
  const home = process.env.USERPROFILE;
  const dir = path.join(home, '.commandcode', 'projects', 'p');
  const history = path.join(home, '.commandcode', 'file-history', 'chat1');
  await mkdir(dir, { recursive: true });
  await mkdir(history, { recursive: true });
  const files = ['.jsonl', '.checkpoints.jsonl', '.meta.json'].map(suffix => path.join(dir, 'chat1' + suffix));
  for (const file of files) await writeFile(file, '{}');
  await writeFile(path.join(dir, 'other.jsonl'), '{}');

  await deleteThread(cwd, 'chat1');
  for (const file of files) assert.equal(await exists(file), false, file);
  assert.equal(await exists(history), false);
  assert.equal(await exists(path.join(dir, 'other.jsonl')), true, 'other chats are untouched');
  await assert.rejects(deleteThread(cwd, 'chat1'), /not found/);
});

test('deleting refuses ids that could escape the folder', async () => {
  await assert.rejects(deleteThread(null, '../etc'), /valid conversation/);
});

test('pictures are saved per chat, restored, and removed with the chat', async () => {
  const { savePictures, loadPictures } = await import('./pictures.mjs');
  const picture = { data: 'aGVsbG8=', mimeType: 'image/png' };
  await savePictures('chat2', 'abc123', [picture, { data: 'x', mimeType: 'text/html' }]);
  assert.deepEqual(await loadPictures('chat2'), { abc123: [picture] });
  await assert.rejects(savePictures('chat2', '../escape', [picture]), /Invalid picture key/);

  const cwd = await mkdtemp(path.join(sandbox, 'project-'));
  const project = await registerProject(cwd);
  await rememberThread(project, 'chat2', 'With pictures');
  await deleteThread(cwd, 'chat2');
  assert.deepEqual(await loadPictures('chat2'), {});
});

test('the Chats folder is named the same way as the chats opened in it', async () => {
  // A chat's folder arrives fully resolved; the Chats folder must too, or the sidebar lists it twice.
  const { cwd } = await workspaceLocation();
  assert.equal((await overview()).defaultWorkspacePath, cwd);
});
