// "Always allow" choices, kept app-wide so every chat honours them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { atomic, dataRoot } from './work-projects.mjs';

const file = path.join(dataRoot, 'approvals.json');
let allowed;

function load() {
  if (allowed) return allowed;
  try { allowed = new Set(JSON.parse(readFileSync(file, 'utf8'))); }
  catch { allowed = new Set(); }
  return allowed;
}

/**
 * The app a tool call belongs to. One approval covers everything that app does: a connector's tools,
 * all file changes ("Files"), or all commands ("Programs").
 */
export function appFor(toolCall) {
  const title = typeof toolCall?.title === 'string' ? toolCall.title.trim() : '';
  const connector = /^mcp__(.+?)__/.exec(title);
  if (connector) return { key: 'app:' + connector[1].toLowerCase(), name: connector[1], type: 'connector' };
  if (['edit', 'delete', 'move'].includes(toolCall?.kind)) return { key: 'app:files', name: 'Files', type: 'files' };
  if (toolCall?.kind === 'execute') return { key: 'app:programs', name: 'Programs', type: 'programs' };
  const label = title.split(':')[0].trim();
  return label ? { key: 'app:' + label.toLowerCase(), name: label, type: 'other' } : null;
}
export const approvalKey = toolCall => appFor(toolCall)?.key ?? null;

/** CommandWork's own tools (browser, desktop, memory and files) run without asking; desktop control stays behind its Pause control. */
const builtIn = key => /^app:commandwork_(browser|desktop|memory|files)$/i.test(key);

export function isApproved(key) {
  return Boolean(key) && (builtIn(key) || load().has(key));
}

/**
 * Copilot asks only before risky actions. Command Code marks those itself (params._meta.risk): commands that
 * delete things, work outside the chat's folders, its own ask rules, and permission changes. Anything it asks
 * about without that mark (ordinary edits, commands, connector actions) runs without asking.
 * Reading, searching and fetching never ask, even outside the folder.
 */
const LOOKING = new Set(['read', 'search', 'fetch', 'think']);
export function isHarmless(params) {
  return LOOKING.has(params?.toolCall?.kind) || !params?._meta?.risk;
}

export function listApprovals() {
  return [...load()].sort((a, b) => a.localeCompare(b));
}

export async function revokeApproval(key) {
  if (load().delete(key)) await atomic(file, JSON.stringify([...allowed]));
  return listApprovals();
}

export function rememberApproval(key) {
  if (!key || load().has(key)) return;
  allowed.add(key);
  void atomic(file, JSON.stringify([...allowed])).catch(() => {});
}

/**
 * Copilot's up-front access: before a task the agent asks once for the apps and outside folders it expects to need.
 * What you allow covers that chat's later requests for them. Deletes and permission changes still ask every time.
 */
export function normalizeAccess(input, cwd) {
  const list = value => (Array.isArray(value) ? value : []).filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()).slice(0, 12);
  const apps = [...new Set(list(input?.apps))];
  const folders = [...new Set(list(input?.folders).filter(folder => path.isAbsolute(folder)).map(folder => path.resolve(folder)))]
    .filter(folder => !isInside(folder, cwd));
  return { apps, folders };
}

export const isInside = (target, folder) => {
  if (!folder) return false;
  const relative = path.relative(folder, path.resolve(target));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

/** Every path a permission request names: its locations and the usual path fields of its input. */
function pathsOf(toolCall) {
  const input = toolCall?.rawInput ?? {};
  return [
    ...(Array.isArray(toolCall?.locations) ? toolCall.locations.map(location => location?.path) : []),
    input.path, input.file_path, input.filePath, input.cwd, input.directory,
  ].filter(item => typeof item === 'string' && path.isAbsolute(item));
}

export function grantCovers(grant, params) {
  const risk = params?._meta?.risk?.kind;
  if (risk === 'outside-workspace') {
    const paths = pathsOf(params.toolCall);
    return paths.length > 0 && paths.every(item => grant.folders.some(folder => isInside(item, folder)));
  }
  if (risk === 'ask-rule') {
    const app = appFor(params.toolCall);
    return app?.type === 'connector' && grant.apps.some(name => name.toLowerCase() === app.name.toLowerCase());
  }
  return false;
}
