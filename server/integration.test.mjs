import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep test projects out of the real %APPDATA%\CommandWork index: work-projects.mjs reads
// APPDATA at import time, so redirect it before loading the server modules.
const testAppData = await mkdtemp(path.join(os.tmpdir(), 'commandwork-appdata-'));
process.env.APPDATA = testAppData;
test.after(() => rm(testAppData, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const { createController } = await import('./controller.mjs');
const { createChatRouter } = await import('./chat-router.mjs');
const { createBrowserTabRegistry } = await import('./browser-tabs.mjs');
const { changedDocuments, scanDocuments } = await import('./task-artifacts.mjs');

test('failed workspace switch preserves the active ACP session', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'commandwork-test-'));
  const controller = createController({
    emit: event => { if (event.kind === 'permission') void controller.dispatch('cancelPermission', { id: event.data.id }); },
    launch: { command: process.execPath, args: [fileURLToPath(new URL('./fixture.mjs', import.meta.url))] },
  });
  try {
    const initial = await controller.dispatch('connect', { cwd });
    assert.ok(initial.sessionId);
    assert.equal((await controller.dispatch('get-workspace-overview')).threads.length, 0);
    await assert.rejects(controller.dispatch('connect', { cwd: path.join(cwd, 'missing') }));
    assert.deepEqual(await controller.dispatch('state'), initial);
    await controller.dispatch('prompt', { text: 'Register this conversation' });
    const second = await controller.dispatch('newSession');
    assert.notEqual(second.sessionId, initial.sessionId);
    assert.equal((await controller.dispatch('loadSession', { sessionId: initial.sessionId })).sessionId, initial.sessionId);
    const target = { projectPath: initial.cwd, sessionId: initial.sessionId };
    await controller.dispatch('thread:rename', { ...target, title: 'Renamed chat' });
    await controller.dispatch('prompt', { text: 'Keep the title I chose' });
    assert.equal((await controller.dispatch('sessions')).sessions.find(thread => thread.sessionId === initial.sessionId)?.title, 'Renamed chat');
    assert.equal((await controller.dispatch('get-workspace-overview')).threads.find(thread => thread.id === initial.sessionId)?.title, 'Renamed chat');
    await controller.dispatch('thread:setArchived', { ...target, archived: true });
    const archived = await controller.dispatch('get-workspace-overview');
    assert.equal(archived.threads.find(thread => thread.id === initial.sessionId)?.archived, true);
    assert.equal((await controller.dispatch('loadSession', { sessionId: initial.sessionId })).sessionId, initial.sessionId);
    const restored = await controller.dispatch('thread:setArchived', { ...target, archived: false });
    assert.equal(restored.threads.find(thread => thread.id === initial.sessionId)?.archived, false);
  } finally {
    controller.close();
    await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('a background thread cannot take over the visible browser', () => {
  const tabs = createBrowserTabRegistry();
  tabs.setVisibleSession('first');
  tabs.add({ tabId: 'a', ownerSessionId: 'first' });
  tabs.add({ tabId: 'b', ownerSessionId: 'second' });
  tabs.select('b');
  assert.equal(tabs.onScreenTabId(), 'a');
  tabs.setVisibleSession('second');
  assert.equal(tabs.onScreenTabId(), 'b');
});

test('indirectly generated nested documents appear in task outputs', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'commandwork-output-'));
  try {
    const before = await scanDocuments(root);
    const folder = path.join('reports', 'weekly', 'archive');
    await mkdir(path.join(root, folder), { recursive: true });
    await writeFile(path.join(root, folder, 'result.md'), '# Result');
    const outputs = changedDocuments(before, await scanDocuments(root), new Set());
    assert.deepEqual(outputs, [{ path: path.join(folder, 'result.md'), title: 'result.md' }]);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('a title the agent sends after the turn is saved straight away', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'commandwork-title-'));
  const controller = createController({
    emit: event => { if (event.kind === 'permission') void controller.dispatch('cancelPermission', { id: event.data.id }); },
    launch: { command: process.execPath, args: [fileURLToPath(new URL('./fixture.mjs', import.meta.url))] },
  });
  try {
    const { sessionId } = await controller.dispatch('connect', { cwd });
    await controller.dispatch('prompt', { text: 'Name this later #late-title' });
    await new Promise(resolve => setTimeout(resolve, 600)); // before the 1.5 s end-of-turn retry
    const saved = (await controller.dispatch('get-workspace-overview')).threads.find(thread => thread.id === sessionId);
    assert.equal(saved?.title, 'Late generated title');
  } finally {
    controller.close();
    await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('a chat deleted in Command Code is dropped, and its mode is kept, Autopilot included', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'commandwork-gone-'));
  const launch = { command: process.execPath, args: [fileURLToPath(new URL('./fixture.mjs', import.meta.url))] };
  const autoCancel = controller => event => { if (event.kind === 'permission') void controller().dispatch('cancelPermission', { id: event.data.id }); };
  let first; let second;
  first = createController({ launch, emit: autoCancel(() => first) });
  try {
    const { sessionId, cwd: resolved } = await first.dispatch('connect', { cwd });
    await first.dispatch('prompt', { text: 'Remember me' });
    await first.dispatch('thread:prefs', { projectPath: resolved, sessionId, mode: 'plan' });
    await first.dispatch('thread:prefs', { projectPath: resolved, sessionId, mode: 'bypassPermissions' });
    assert.equal((await first.dispatch('get-workspace-overview')).threads.find(t => t.id === sessionId)?.mode, 'bypassPermissions');
    first.close();
    // A fresh fixture process has no record of the session, just like a chat deleted in the CLI.
    second = createController({ launch, emit: autoCancel(() => second) });
    await assert.rejects(second.dispatch('reconnectThread', { cwd, sessionId }), /no longer exists in Command Code/);
    assert.equal((await second.dispatch('get-workspace-overview')).threads.some(t => t.id === sessionId), false);
  } finally {
    first.close();
    second?.close();
    await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('a second chat finishes while the first waits for its own approval', { timeout: 10000 }, async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'commandwork-parallel-'));
  const permissions = new Map();
  const events = [];
  const router = createChatRouter({
    emit(event) {
      events.push(event);
      if (event.kind !== 'permission') return;
      if (permissions.has(event.chatId)) {
        const resolve = permissions.get(event.chatId);
        permissions.delete(event.chatId);
        resolve(event.data.id);
      } else {
        void router.dispatch('permission', { chatId: event.chatId, id: event.data.id, optionId: 'allow-once' });
      }
    },
    launch: { command: process.execPath, args: [fileURLToPath(new URL('./fixture.mjs', import.meta.url))] },
  });
  const waitForPermission = id => new Promise(resolve => permissions.set(id, resolve));
  try {
    await router.dispatch('workspace:select', { cwd });
    assert.equal(await router.dispatch('state'), null);
    const a = await router.dispatch('chat:start', { cwd });
    let aFinished = false;
    const permissionA = waitForPermission(a.sessionId);
    const turnA = router.dispatch('prompt', { chatId: a.sessionId, text: 'First task' });
    void turnA.then(() => { aFinished = true; }, () => { aFinished = true; });
    const idA = await permissionA;
    const b = await router.dispatch('chat:start', { cwd });
    assert.notEqual(b.sessionId, a.sessionId);
    const permissionB = waitForPermission(b.sessionId);
    const turnB = router.dispatch('prompt', { chatId: b.sessionId, text: 'Side question' });
    void turnB.catch(() => {});
    const idB = await permissionB;
    await router.dispatch('permission', { chatId: b.sessionId, id: idB, optionId: 'src/app.ts' });
    assert.equal((await turnB).stopReason, 'end_turn');
    assert.equal(aFinished, false);
    assert.equal((await router.dispatch('chat:select', { sessionId: a.sessionId })).running, true);
    await router.dispatch('permission', { chatId: a.sessionId, id: idA, optionId: 'src/index.ts' });
    assert.equal((await turnA).stopReason, 'end_turn');
    for (const session of [a, b]) {
      assert.ok(events.some(event => event.chatId === session.sessionId &&
        event.kind === 'update' && event.data.sessionUpdate === 'agent_message_chunk'));
    }
  } finally {
    router.close();
    await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
