/**
 * Every place CommandWork touches Command Code outside ACP: launching it, its CLI commands,
 * its files in ~/.commandcode and its account API. When Command Code changes, this is the one file to update.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readdir, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify, stripVTControlCharacters } from 'node:util';

const execute = promisify(execFile);

/** A path inside Command Code's own folder. */
const commandCodePath = (...parts) => path.join(os.homedir(), '.commandcode', ...parts);

/** The command that starts Command Code over ACP with CommandWork's policy loaded (1.74 or newer). */
export function commandCodeLaunch() {
  const policy = fileURLToPath(new URL('./research-policy.ts', import.meta.url));
  if (process.platform !== 'win32') return { command: 'command-code', args: ['--mod', policy, 'acp'] };
  const roots = [process.env.APPDATA && path.join(process.env.APPDATA, 'npm'),
    ...(process.env.PATH ?? '').split(path.delimiter)].filter(Boolean);
  const installs = roots.map((root) => path.join(root, 'node_modules', 'command-code'));
  if (process.env.ProgramFiles) {
    installs.push(path.join(process.env.ProgramFiles, 'Command Code', 'resources', 'app', 'node_modules', 'command-code'));
  }
  const supported = installs.find((root) => {
    try {
      const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
      const [major, minor] = version.split('.').map(Number);
      return major > 1 || (major === 1 && minor >= 74);
    } catch {
      return false;
    }
  });
  const entry = process.env.COMMANDWORK_COMMAND_CODE_ENTRY ?? (supported && path.join(supported, 'dist', 'index.mjs'));
  if (!entry) throw new Error('Command Code is not installed or unavailable on this device.');
  return { command: 'node.exe', args: [entry, '--mod', policy, 'acp'] };
}

/** Runs a Command Code CLI command and returns its plain-text output. */
export async function runCommandCode(args, timeout = 10000) {
  const launch = commandCodeLaunch();
  const { stdout } = await execute(launch.command, [...launch.args.slice(0, -3), ...args], {
    windowsHide: true, timeout, maxBuffer: 128 * 1024,
    cwd: os.homedir(), env: { ...process.env, COMMANDCODE_SKIP_UPDATES: '1', NO_COLOR: '1' },
  });
  return stripVTControlCharacters(stdout);
}

/** One of Command Code's JSON files (auth.json, config.json, mcp.json), or null. */
export async function readCommandCodeJson(name) {
  try {
    return JSON.parse(await readFile(commandCodePath(name), 'utf8'));
  } catch {
    return null;
  }
}

/** GET on Command Code's account API with the saved key, as the CLI does. Null when signed out or offline. */
export async function accountApi(endpoint) {
  const auth = await readCommandCodeJson('auth.json');
  if (typeof auth?.apiKey !== 'string' || !auth.apiKey) return null;
  try {
    const response = await fetch(`https://api.commandcode.ai${endpoint}`, {
      headers: { Authorization: `Bearer ${auth.apiKey}` }, signal: AbortSignal.timeout(5000),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/** The models in Command Code's latest cached catalog. */
export async function catalogModels() {
  const dir = commandCodePath('cache', 'model-catalog', 'v1');
  const latest = (await readdir(dir).catch(() => [])).filter((name) => name.startsWith('catalog-') && name.endsWith('.json')).sort().at(-1);
  if (!latest) return [];
  try {
    const raw = JSON.parse(await readFile(path.join(dir, latest), 'utf8'));
    return Array.isArray(raw?.body?.data) ? raw.body.data : [];
  } catch {
    return [];
  }
}

/** The connectors in Command Code's mcp.json. Missing file means none; an unreadable one throws. */
export async function mcpServers() {
  try {
    return JSON.parse(await readFile(commandCodePath('mcp.json'), 'utf8')).mcpServers ?? {};
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error('Could not read the Command Code connector configuration.');
  }
}

/** Where Command Code keeps a chat's transcript, or null. */
async function chatTranscriptPath(sessionId) {
  const dir = commandCodePath('projects');
  const folders = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of folders) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(dir, entry.name, sessionId + '.jsonl');
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch { /* Keep looking. */ }
  }
  return null;
}

/** Removes everything Command Code keeps for a chat. */
export async function deleteChatFiles(sessionId) {
  const dir = commandCodePath('projects');
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue;
    for (const suffix of ['.jsonl', '.checkpoints.jsonl', '.meta.json']) {
      await rm(path.join(dir, entry.name, sessionId + suffix), { force: true });
    }
  }
  await rm(commandCodePath('file-history', sessionId), { recursive: true, force: true }).catch(() => {});
}

/** A past chat rebuilt from Command Code's transcript file, as transcript items. */
export async function readThreadHistory(sessionId) {
  if (typeof sessionId !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(sessionId)) {
    return { items: [] };
  }
  const filePath = await chatTranscriptPath(sessionId);
  if (!filePath) return { items: [] };

  let raw = '';
  try {
    raw = await readFile(filePath, 'utf8');
  } catch {
    return { items: [] };
  }

  const items = [];
  let model;
  let seq = 0;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry?.type !== 'message' || !entry.message) continue;
    const msg = entry.message;
    if (typeof entry.model === 'string' && entry.model) model = entry.model;
    const blocks = Array.isArray(msg.content) ? msg.content : [];
    if (msg.role === 'user') {
      const text = blocks
        .filter(b => b?.type === 'text' && typeof b.text === 'string')
        .map(b => b.text)
        .join('\n');
      if (text) items.push({ id: `hist-${++seq}`, kind: 'user', text });
    } else if (msg.role === 'assistant') {
      for (const block of blocks) {
        if (!block || typeof block !== 'object') continue;
        if (block.type === 'thinking' && typeof block.thinking === 'string' && block.thinking) {
          const last = items[items.length - 1];
          if (last && last.kind === 'thought') last.text += block.thinking;
          else items.push({ id: `hist-${++seq}`, kind: 'thought', text: block.thinking });
        } else if (block.type === 'tool_use' && typeof block.name === 'string') {
          items.push({
            id: `hist-${++seq}`,
            kind: 'tool',
            toolCallId: typeof block.id === 'string' ? block.id : `hist-tool-${seq}`,
            title: block.name,
            status: 'completed',
          });
        } else if (block.type === 'text' && typeof block.text === 'string' && block.text) {
          const last = items[items.length - 1];
          if (last && last.kind === 'assistant') last.text += block.text;
          else items.push({ id: `hist-${++seq}`, kind: 'assistant', text: block.text });
        }
      }
    }
  }
  return { items, ...(model ? { model } : {}) };
}
