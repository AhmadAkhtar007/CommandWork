// The document toolkit: the bundled OfficeCLI program and the skills that tell the agent how to make each file type.
import { cpSync, existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const officeDir = fileURLToPath(new URL('.', import.meta.url));
const skillsDir = path.join(officeDir, 'skills');

/** Copies our skills into Command Code's personal skills folder, replacing older copies of the same skills. */
export function installSkills(home = os.homedir()) {
  const target = path.join(home, '.commandcode', 'skills');
  for (const name of readdirSync(skillsDir)) {
    cpSync(path.join(skillsDir, name), path.join(target, name), { recursive: true, force: true });
  }
}

/** The agent's environment with officecli on PATH and its self-updates off, so every PC runs the version we ship. */
export function withOffice(env) {
  if (!existsSync(path.join(officeDir, 'officecli.exe'))) return env;
  const key = Object.keys(env).find(name => name.toUpperCase() === 'PATH') ?? 'PATH';
  return { ...env, [key]: officeDir + path.delimiter + (env[key] ?? ''), OFFICECLI_SKIP_UPDATE: '1' };
}
