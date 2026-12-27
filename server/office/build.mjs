// Fetches the pinned OfficeCLI release (Apache-2.0, github.com/iOfficeAI/OfficeCLI) and checks it against its published SHA-256.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const VERSION = 'v1.0.165';
const SHA256 = 'cd983991c456c820fc85121dabcf4694d58a86a627821cbdde3b4c5452688ed5';
const output = fileURLToPath(new URL('./officecli.exe', import.meta.url));
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');

if (process.platform === 'win32' && !(existsSync(output) && sha(output) === SHA256)) {
  const url = `https://github.com/iOfficeAI/OfficeCLI/releases/download/${VERSION}/officecli-win-x64.exe`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not download OfficeCLI: ' + response.status);
  const temp = output + '.download';
  writeFileSync(temp, Buffer.from(await response.arrayBuffer()));
  if (sha(temp) !== SHA256) throw new Error('OfficeCLI download failed its checksum.');
  renameSync(temp, output);
  console.log('Fetched OfficeCLI ' + VERSION + '.');
}
