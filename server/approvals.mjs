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

/** CommandWork's own tools (browser, desktop and memory) run without asking; desktop control stays behind its Pause control. */
const builtIn = key => /^app:commandwork_(browser|desktop|memory)$/i.test(key);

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
