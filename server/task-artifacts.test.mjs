import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { scanDocuments } from './task-artifacts.mjs';

test('the folder scan checks files side by side, keeps folder order and skips ignored folders', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'commandwork-scan-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  for (const file of ['a.md', 'b/one.md', 'b/two.md', 'c.md', 'd.md', 'node_modules/x.js', '.hidden/y.md']) {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), file);
  }
  const realStat = fs.stat;
  let active = 0, most = 0;
  t.mock.method(fs, 'stat', async (...args) => {
    most = Math.max(most, ++active);
    // The first file answers last, so order cannot depend on which check finishes first.
    await new Promise(resolve => setTimeout(resolve, args[0].endsWith('a.md') ? 60 : 20));
    try { return await realStat(...args); } finally { active--; }
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });

  const found = await scanDocuments(root);
  assert.deepEqual([...found.keys()], ['a.md', path.join('b', 'one.md'), path.join('b', 'two.md'), 'c.md', 'd.md']);
  const info = await realStat(path.join(root, 'a.md'));
  assert.equal(found.get('a.md'), `${info.mtimeMs}:${info.size}`);
  assert.ok(most > 1, `only ${most} file was checked at a time`);
});
