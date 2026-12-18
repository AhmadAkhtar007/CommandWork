// The research browser, its broker and the panel's file access, with Electron faked.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createBroker } from './broker.mjs';
import { createResearchBrowser } from './research-browser.mjs';
import { handleAttachments, handleFiles } from './workspace-files.mjs';

let nextTarget = 0;
function fakeView() {
  const handlers = {};
  let url = 'about:blank';
  let attached = false;
  const commands = [];
  const page = {
    commands,
    closed: false,
    on: (event, handler) => { (handlers[event] ??= []).push(handler); },
    fire: (event, ...args) => { for (const handler of handlers[event] ?? []) handler(...args); },
    debugger: {
      attach: () => { attached = true; },
      detach: () => { attached = false; },
      isAttached: () => attached,
      sendCommand: async (name, params) => {
        commands.push([name, params]);
        return name === 'Target.getTargetInfo' ? { targetInfo: { targetId: 't' + ++nextTarget } } : {};
      },
    },
    setWindowOpenHandler() {},
    setVisualZoomLevelLimits: async () => {},
    session: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} },
    loadURL: async next => { url = next; },
    getURL: () => url,
    getTitle: () => (url === 'about:blank' ? '' : 'Page'),
    isLoading: () => false,
    isDestroyed: () => page.closed,
    navigationHistory: { canGoBack: () => false, canGoForward: () => false, goBack() {}, goForward() {}, clear() {} },
    reload() { page.reloaded = true; },
    stop() {},
    close() { page.closed = true; },
    getZoomFactor: () => 1,
    setZoomFactor() {},
  };
  return { webContents: page, visible: false, setVisible(shown) { this.visible = shown; }, setBounds(bounds) { this.bounds = bounds; } };
}

function setup() {
  const views = [];
  const sent = [];
  const window = {
    isDestroyed: () => false,
    webContents: { send: (channel, state) => sent.push(state) },
    contentView: { addChildView: view => views.push(view), removeChildView: view => views.splice(views.indexOf(view), 1) },
  };
  const opened = [];
  const browser = createResearchBrowser({
    window, createView: () => fakeView(), openExternal: async url => { opened.push(url); },
    browserPort: 9222, brokerUrl: () => 'http://127.0.0.1:1', scripts: { browser: 'browser-mcp.mjs', desktop: 'desktop-mcp.mjs' },
  });
  return { browser, views, sent, opened };
}

/** Starts a chat with its own browser, as the chat router does. */
async function chat(browser, cwd, id) {
  const binding = await browser.bindBrowser(cwd, null);
  binding.commit(id);
  return { owner: JSON.stringify([cwd, id]), token: binding.servers[0].args.at(-1), servers: binding.servers };
}

test('each chat gets its own browser tab and its own key for the helper', async () => {
  const { browser } = setup();
  const one = await chat(browser, 'C:\\work', 'a');
  const two = await chat(browser, 'C:\\work', 'b');
  assert.equal(browser.tabsFor(one.owner).length, 1);
  assert.notDeepEqual(browser.tabsFor(one.owner), browser.tabsFor(two.owner));
  assert.notEqual(one.token, two.token);
  assert.equal(browser.bindingFor(one.token).owner, one.owner);
  assert.ok(one.servers[0].args.includes('http://127.0.0.1:9222'));
});

test('the panel only lists the tabs of the chat on screen', async () => {
  const { browser } = setup();
  await chat(browser, 'C:\\work', 'a');
  const two = await chat(browser, 'C:\\work', 'b');
  await browser.addTab(two.owner);
  browser.showSession({ cwd: 'C:\\work', sessionId: 'b', running: false });
  assert.equal((await browser.handle({ action: 'state' })).tabs.length, 2);
  browser.showSession({ cwd: 'C:\\work', sessionId: 'a', running: false });
  assert.equal((await browser.handle({ action: 'state' })).tabs.length, 1);
});

test("a chat's last tab is blanked, not destroyed, so the agent keeps a page to work in", async () => {
  const { browser, views } = setup();
  const one = await chat(browser, 'C:\\work', 'a');
  const [only] = browser.tabsFor(one.owner);
  browser.closeTab(one.owner, only);
  assert.deepEqual(browser.tabsFor(one.owner), [only]);
  const extra = await browser.addTab(one.owner);
  const before = views.length;
  browser.closeTab(one.owner, extra);
  assert.equal(views.length, before - 1);
  assert.deepEqual(browser.tabsFor(one.owner), [only]);
});

test("another chat's tab can't be closed", async () => {
  const { browser } = setup();
  const one = await chat(browser, 'C:\\work', 'a');
  const two = await chat(browser, 'C:\\work', 'b');
  assert.throws(() => browser.closeTab(two.owner, browser.tabsFor(one.owner)[0]), /another chat/);
});

test("the agent's tab is pinned while it works, can't be closed, and is let go when the reply ends", async () => {
  const { browser, views } = setup();
  const one = await chat(browser, 'C:\\work', 'a');
  await browser.addTab(one.owner);
  const [agentTab] = browser.tabsFor(one.owner);
  browser.showSession({ cwd: 'C:\\work', sessionId: 'a', running: true });
  await browser.markAgentTab(one.owner, agentTab);
  assert.equal((await browser.handle({ action: 'state' })).agentTabId, agentTab);
  const page = views[0].webContents;
  assert.ok(page.commands.some(([name]) => name === 'Emulation.setDeviceMetricsOverride'));
  assert.throws(() => browser.closeTab(one.owner, agentTab), /in use by the agent/);
  browser.showSession({ cwd: 'C:\\work', sessionId: 'a', running: false });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal((await browser.handle({ action: 'state' })).agentTabId, '');
  assert.ok(page.commands.some(([name]) => name === 'Emulation.clearDeviceMetricsOverride'));
});

test('while you have control, the agent waits until you hand it back', async () => {
  const { browser } = setup();
  const one = await chat(browser, 'C:\\work', 'a');
  const [tab] = browser.tabsFor(one.owner);
  browser.showSession({ cwd: 'C:\\work', sessionId: 'a', running: true });
  await browser.handle({ action: 'takeOver' });
  assert.equal((await browser.handle({ action: 'state' })).handoff, true);
  let used = false;
  const waiting = browser.markAgentTab(one.owner, tab).then(() => { used = true; });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(used, false);
  await browser.handle({ action: 'resumeAgent' });
  await waiting;
  assert.equal(used, true);
  assert.equal((await browser.handle({ action: 'state' })).handoff, false);
});

test('the address bar only goes to websites, and a load error is reported on its tab', async () => {
  const { browser, views } = setup();
  await chat(browser, 'C:\\work', 'a');
  browser.showSession({ cwd: 'C:\\work', sessionId: 'a', running: false });
  await assert.rejects(browser.handle({ action: 'navigate', url: 'file:///C:/secret.txt' }), /website URL/);
  await browser.handle({ action: 'navigate', url: 'https://example.com/' });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal((await browser.handle({ action: 'state' })).url, 'https://example.com/');
  views[0].webContents.fire('did-fail-load', {}, -105, 'ERR_NAME_NOT_RESOLVED', 'https://nope.invalid/', true);
  assert.equal((await browser.handle({ action: 'state' })).error, 'ERR_NAME_NOT_RESOLVED');
});

test('only website links open outside', async () => {
  const { browser, opened } = setup();
  await browser.handle({ action: 'openExternal', url: 'https://commandcode.ai/pricing' });
  await browser.handle({ action: 'openExternal', url: 'file:///C:/Windows' });
  assert.deepEqual(opened, ['https://commandcode.ai/pricing']);
});

test('a chat can have at most twelve tabs', async () => {
  const { browser } = setup();
  const one = await chat(browser, 'C:\\work', 'a');
  for (let count = 1; count < 12; count++) await browser.addTab(one.owner);
  await assert.rejects(browser.addTab(one.owner), /Close a tab/);
});

test('the broker refuses requests without a chat key, and each chat reaches only its own tabs', async () => {
  const { browser } = setup();
  const one = await chat(browser, 'C:\\work', 'a');
  const two = await chat(browser, 'C:\\work', 'b');
  let settings = { browser: true, desktop: true };
  const broker = await createBroker({ browser, desktop: {}, getSettings: () => settings });
  const call = (route, token) => fetch(broker.url + route, { method: 'POST', headers: token ? { authorization: token } : {} });
  try {
    assert.equal((await call('/tabs')).status, 403);
    assert.deepEqual(await (await call('/tabs', one.token)).json(), browser.tabsFor(one.owner));
    const other = browser.tabsFor(two.owner)[0];
    const refused = await call('/close/' + other, one.token);
    assert.equal(refused.status, 409);
    assert.match(await refused.json(), /Unknown tab/);
    settings = { browser: false, desktop: true };
    assert.match(await (await call('/tabs', one.token)).json(), /turned off in Settings/);
  } finally {
    broker.close();
  }
});

test('the panel lists and reads files inside the chat folder, and nothing outside it', async () => {
  // Windows may hand out a short (8.3) temp path; the app's chat folders are full paths.
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'cw-files-')));
  await writeFile(path.join(root, 'notes.md'), '# Notes');
  await writeFile(path.join(root, '.secret'), 'hidden');
  await mkdir(path.join(root, 'node_modules'));
  const controller = { dispatch: async () => ({ cwd: root }) };
  const files = payload => handleFiles(payload, { controller });
  assert.deepEqual((await files({ action: 'list' })).map(entry => entry.name), ['notes.md']);
  assert.deepEqual(await files({ action: 'read', file: 'notes.md' }), { type: 'markdown', content: '# Notes' });
  await assert.rejects(files({ action: 'read', file: '..' }), /outside this workspace/);
  await files({ action: 'write', file: 'notes.md', content: '# Changed' });
  assert.equal(await readFile(path.join(root, 'notes.md'), 'utf8'), '# Changed');
});

test('a chat on screen opens its own files even when the engine is running another chat', async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'cw-chatfiles-')));
  const other = await realpath(await mkdtemp(path.join(os.tmpdir(), 'cw-other-')));
  await writeFile(path.join(root, 'Brief.md'), '# Brief');
  // The engine has no chat, or a different one: the panel names the folder of the chat on screen.
  for (const state of [null, { cwd: other }]) {
    const controller = { dispatch: async action => action === 'state' ? state
      : { projects: [], threads: [{ id: 'c1', projectPath: root }], defaultWorkspacePath: path.join(root, 'none') } };
    assert.deepEqual(await handleFiles({ action: 'read', file: 'Brief.md', chatPath: root }, { controller }), { type: 'markdown', content: '# Brief' });
  }
  // A folder that is not one of your chats' folders is refused.
  const controller = { dispatch: async action => action === 'state' ? null : { projects: [], threads: [], defaultWorkspacePath: other } };
  await assert.rejects(handleFiles({ action: 'read', file: 'Brief.md', chatPath: root }, { controller }), /unavailable/);
});

test('attachments are copied into the chat folder, and only document types are taken', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cw-attach-'));
  const source = await mkdtemp(path.join(os.tmpdir(), 'cw-source-'));
  await writeFile(path.join(source, 'brief.pdf'), 'pdf');
  await writeFile(path.join(source, 'tool.exe'), 'exe');
  const controller = { dispatch: async () => ({ cwd: root, running: false }) };
  const staged = await handleAttachments('stage', { cwd: root, paths: [path.join(source, 'brief.pdf')] }, { controller });
  assert.match(staged[0], /^attachments-.+\/1-brief\.pdf$/);
  assert.deepEqual(await readdir(path.join(root, staged[0].split('/')[0])), ['1-brief.pdf']);
  await assert.rejects(handleAttachments('stage', { cwd: root, paths: [path.join(source, 'tool.exe')] }, { controller }), /Choose a TXT/);
});

test('the desktop helper gets the broker address as text, like the browser helper', async () => {
  if (process.platform !== 'win32') return;
  const { browser } = setup();
  const { servers } = await chat(browser, 'C:\\work', 'a');
  const desktop = servers.find(server => server.name === 'commandwork_desktop');
  // The servers travel to Command Code as JSON; anything that isn't text would arrive as null.
  assert.deepEqual(JSON.parse(JSON.stringify(desktop.args)).slice(1), ['http://127.0.0.1:1', servers[0].args.at(-1)]);
});
