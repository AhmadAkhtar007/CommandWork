import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installSkills, officeDir, withOffice } from './index.mjs';

test('skills are copied into Command Code and point at the bundled officecli', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'cw-skills-'));
  installSkills(home);
  const target = path.join(home, '.commandcode', 'skills');
  assert.deepEqual(readdirSync(target).sort(), ['commandwork-pdf', 'officecli', 'officecli-docx', 'officecli-pptx', 'officecli-xlsx']);
  for (const name of readdirSync(target)) {
    const skill = readFileSync(path.join(target, name, 'SKILL.md'), 'utf8');
    assert.match(skill, new RegExp('^---\\r?\\nname: ' + name));
    assert.doesNotMatch(skill, /d\.officecli\.ai|pip install|cdn\.jsdelivr/);
  }
});

test('the agent gets officecli on PATH with updates off', { skip: !existsSync(path.join(officeDir, 'officecli.exe')) }, () => {
  const env = withOffice({ Path: 'C:\\Windows' });
  assert.ok(env.Path.startsWith(officeDir));
  assert.equal(env.OFFICECLI_SKIP_UPDATE, '1');
  assert.equal(Object.keys(env).filter(key => key.toUpperCase() === 'PATH').length, 1);
});
