import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installSkills, officeDir, withOffice } from './index.mjs';

test('skills are copied into Command Code and point at the bundled officecli', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'cw-skills-'));
  installSkills(home);
  const target = path.join(home, '.commandcode', 'skills');
  assert.deepEqual(readdirSync(target).sort(), ['commandwork-dashboard', 'commandwork-pdf', 'commandwork-website', 'officecli', 'officecli-docx', 'officecli-pptx', 'officecli-xlsx']);
  for (const name of readdirSync(target)) {
    const skill = readFileSync(path.join(target, name, 'SKILL.md'), 'utf8');
    assert.match(skill, new RegExp('^---\\r?\\nname: ' + name));
    assert.doesNotMatch(skill, /d\.officecli\.ai|pip install|cdn\.jsdelivr/);
  }
});

test('charts are built into the dashboard, with nothing loaded from the internet', () => {
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'cw dash-')), 'a.html');
  writeFileSync(file, '<head><!-- chart.js --></head><body>mine</body>');
  execFileSync('node', [path.join(officeDir, 'skills', 'commandwork-dashboard', 'inline-charts.mjs'), file]);
  const html = readFileSync(file, 'utf8');
  const library = readFileSync(path.join(officeDir, 'skills', 'commandwork-dashboard', 'chart.js'), 'utf8');
  assert.equal(html, '<head><script>' + library + '</script></head><body>mine</body>');
});

test('the agent gets officecli on PATH with updates off', { skip: !existsSync(path.join(officeDir, 'officecli.exe')) }, () => {
  const env = withOffice({ Path: 'C:\\Windows' });
  assert.ok(env.Path.startsWith(officeDir));
  assert.equal(env.OFFICECLI_SKIP_UPDATE, '1');
  assert.equal(Object.keys(env).filter(key => key.toUpperCase() === 'PATH').length, 1);
});
