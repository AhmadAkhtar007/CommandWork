// On-screen test: it opens a small window on your desktop for a few seconds, so it is not part of `pnpm test`.
// Run it on purpose with `pnpm test:desktop` after changing the Windows helper (server/desktop-use/ComputerUse.cs).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createDesktopUse } from './desktop-use/index.mjs';
test('the real helper fills a field and presses a button in the background', { skip: process.platform !== 'win32', timeout: 60_000 }, async () => {
  const { spawn, spawnSync } = await import('node:child_process');
  const { existsSync, mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const framework = ['Framework64', 'Framework'].map(name => path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', name, 'v4.0.30319'))
    .find(folder => existsSync(path.join(folder, 'csc.exe')));
  if (!framework) return;
  const exe = path.join(mkdtempSync(path.join(os.tmpdir(), 'cw-form-')), 'cwtestform.exe');
  const source = new URL('./fixtures/TestForm.cs', import.meta.url);
  const built = spawnSync(path.join(framework, 'csc.exe'), ['/nologo', '/target:winexe', '/out:' + exe, '/reference:System.Windows.Forms.dll', path.normalize(decodeURIComponent(source.pathname.slice(1)))], { windowsHide: true });
  assert.equal(built.status, 0, String(built.stdout));
  const form = spawn(exe, [], { stdio: 'ignore' });
  const desktop = createDesktopUse();
  try {
    const title = 'CW Background Test';
    let listed;
    for (let i = 0; i < 50 && !listed; i++) {
      listed = (await desktop.listWindows()).find(item => item.title.startsWith(title));
      if (!listed) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(listed, 'the test window appears');
    const ui = await desktop.readUi('test', { windowId: listed.id });
    const field = Number(/#(\d+) \[Edit\]/.exec(ui.text)?.[1]);
    const button = Number(/#(\d+) \[Button\] "Apply"/.exec(ui.text)?.[1]);
    assert.ok(field && button, ui.text);
    await desktop.control('test', { windowId: listed.id, element: field, action: 'set_value', text: 'hello' });
    await desktop.control('test', { windowId: listed.id, element: button, action: 'invoke', name: 'Apply' });
    let after;
    for (let i = 0; i < 30 && !after?.title.endsWith('hello'); i++) {
      after = (await desktop.listWindows()).find(item => item.id === listed.id);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(after.title, title + ': hello');
    await assert.rejects(desktop.control('test', { windowId: listed.id, element: button, action: 'invoke', name: 'Something else' }), /read_ui again/);
  } finally {
    form.kill();
    await desktop.close();
  }
});
