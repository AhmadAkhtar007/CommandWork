import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { BUILT_INS, createDesktopUse, matchApp, resolveOpenTarget } from './desktop-use/index.mjs';

const win32 = process.platform === 'win32';

test('known folders, paths and web addresses resolve; programs are refused', () => {
  assert.deepEqual(resolveOpenTarget('Documents', 'C:\\Users\\me'), { kind: 'path', target: path.join('C:\\Users\\me', 'Documents') });
  assert.deepEqual(resolveOpenTarget('my downloads folder', 'C:\\Users\\me'), { kind: 'path', target: path.join('C:\\Users\\me', 'Downloads') });
  assert.equal(resolveOpenTarget('https://example.com').kind, 'url');
  assert.throws(() => resolveOpenTarget('C:\\tools\\setup.exe'), /Programs and scripts/);
  assert.throws(() => resolveOpenTarget('C:\\x\\run.ps1'), /Programs and scripts/);
  assert.throws(() => resolveOpenTarget('  '), /Say what to open/);
});

test('apps match by alias, then prefix, then substring', () => {
  assert.equal(matchApp(BUILT_INS, 'file explorer').app, 'explorer');
  assert.equal(matchApp(BUILT_INS, 'Calc').app, 'calculatorapp');
  const apps = [{ app: 'winword', name: 'Word' }, { app: 'gemini', name: 'Gemini' }];
  assert.equal(matchApp(apps, 'gem').app, 'gemini');
  assert.equal(matchApp(apps, 'word.exe').app, 'winword');
  assert.equal(matchApp(apps, 'photoshop'), undefined);
});

/** A fake desktop: one maximized window that is minimized until focused, then animates for two reads. */
function fakeDriver() {
  const calls = [];
  let reads = 0;
  let restored = false;
  const region = () => (!restored ? { x: -32000, y: -32000, width: 160, height: 28 }
    : reads++ < 2 ? { x: -8, y: -8, width: 1200 + reads, height: 800 } : { x: -8, y: -8, width: 1936, height: 1048 });
  return {
    calls,
    async windows() { return [{ id: 'w1', title: 'notes.txt - Notepad', app: 'notepad', minimized: !restored, focused: restored, region: region() }]; },
    async focus() { restored = true; },
    async screenshot(area, options) { calls.push({ area, options }); return { png: new Uint8Array([1]), width: 1400, height: 758 }; },
    async input(steps) { calls.push({ steps }); return { completed: steps.length }; },
    async close() {},
  };
}

test('a minimized, maximized window is restored, settled and captured from inside', { skip: !win32 }, async () => {
  const driver = fakeDriver();
  const desktop = createDesktopUse({ driver });
  const shot = await desktop.capture('chat', true, { windowTitle: 'notepad' });
  assert.equal(shot.title, 'notes.txt - Notepad');
  assert.deepEqual(driver.calls[0].area, { x: 0, y: 0, width: 1936, height: 1048 });
  const done = await desktop.act('chat', { type: 'click', x: 700, y: 379 });
  assert.equal(done.completed, 1);
});

test('unknown windows list what is open and point to launch', { skip: !win32 }, async () => {
  const desktop = createDesktopUse({ driver: fakeDriver() });
  await assert.rejects(desktop.capture('chat', true, { windowTitle: 'gemini' }), /Open windows: "notes.txt - Notepad".*desktop_launch/);
});

test('background control acts through UI Automation without taking the front', { skip: !win32 }, async () => {
  const driver = fakeDriver();
  let focused = 0;
  driver.focus = async () => { focused++; };
  driver.axAct = async (id, fields) => { driver.calls.push({ id, fields }); return { element: fields.element, name: 'Save' }; };
  const desktop = createDesktopUse({ driver });
  const done = await desktop.control('chat', { windowTitle: 'notepad', element: 4, action: 'invoke', name: 'Save' });
  assert.equal(done.name, 'Save');
  assert.deepEqual(driver.calls[0], { id: 'w1', fields: { element: 4, action: 'invoke', name: 'Save' } });
  assert.equal(focused, 0);
  await assert.rejects(desktop.control('chat', { windowTitle: 'notepad', element: 4, action: 'set_value' }), /needs text/);
  await assert.rejects(desktop.control('chat', { windowTitle: 'notepad', element: 0, action: 'invoke' }), /#number/);
});

test('looking at a minimized window shows it behind your windows and never takes the front', { skip: !win32 }, async () => {
  const driver = fakeDriver();
  let focused = 0;
  const behind = [];
  const restore = driver.focus;
  driver.focus = async () => { focused++; };
  driver.behind = async id => { behind.push(id); await restore(); };
  const desktop = createDesktopUse({ driver });
  const shot = await desktop.capture('chat', true, { windowTitle: 'notepad' });
  assert.equal(shot.title, 'notes.txt - Notepad');
  assert.deepEqual(behind, ['w1']);
  assert.equal(focused, 0);
});

test('two chats keep their own windows and work in the background at the same time', { skip: !win32 }, async () => {
  const driver = fakeDriver();
  driver.windows = async () => [
    { id: 'w1', title: 'notes.txt - Notepad', app: 'notepad', region: { x: 0, y: 0, width: 800, height: 600 } },
    { id: 'w2', title: 'Book1 - Excel', app: 'excel', region: { x: 0, y: 0, width: 800, height: 600 } },
  ];
  driver.axAct = async (id, fields) => { driver.calls.push({ id, fields }); return { element: fields.element }; };
  const desktop = createDesktopUse({ driver });
  await Promise.all([
    desktop.control('chat-a', { windowTitle: 'notepad', element: 1, action: 'invoke' }),
    desktop.control('chat-b', { windowTitle: 'excel', element: 2, action: 'invoke' }),
  ]);
  // Each chat's next call, with no window named, stays in its own window.
  await desktop.control('chat-a', { element: 3, action: 'invoke' });
  await desktop.control('chat-b', { element: 4, action: 'invoke' });
  assert.deepEqual(driver.calls.map(call => [call.id, call.fields.element]), [['w1', 1], ['w2', 2], ['w1', 3], ['w2', 4]]);
  desktop.stop('chat-a');
  // Stopping one chat leaves the other in its own window.
  await desktop.control('chat-b', { element: 5, action: 'invoke' });
  assert.deepEqual(driver.calls.at(-1), { id: 'w2', fields: { element: 5, action: 'invoke' } });
});

// The real helper against a real window: a tiny form compiled for the test, so no app of the user's is touched.