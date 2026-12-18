// Memory: facts about the user and their work, kept across chats.
// Each scope (global, or one project) is a folder: MEMORY.md holds one line per topic and is added to every chat;
// <topic>.md holds the detail and is read only when a task needs it. Past chats are searched, never pre-loaded.
import path from 'node:path';
import { readFile, rm } from 'node:fs/promises';
import { atomic, dataRoot } from './work-projects.mjs';
import { readThreadHistory } from './command-code.mjs';

export const INDEX_LIMIT = 6000; // characters, about 1,500 tokens
const DETAIL_LIMIT = 8000;
const validTopic = /^[a-z0-9][a-z0-9-]{0,47}$/;

export function memoryDir(scope, projectId) {
  if (scope === 'global') return path.join(dataRoot, 'memory');
  if (scope === 'project' && projectId && projectId !== 'chats') return path.join(dataRoot, 'projects', projectId, 'memory');
  return null;
}

async function read(file) {
  try { return await readFile(file, 'utf8'); } catch { return ''; }
}

function parseIndex(text) {
  const lines = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = /^- \[([a-z0-9-]+)\] (.+)$/.exec(line.trim());
    if (match) lines.set(match[1], match[2]);
  }
  return lines;
}
const formatIndex = lines => [...lines].map(([topic, summary]) => `- [${topic}] ${summary}`).join('\n') + (lines.size ? '\n' : '');

export async function readIndex(dir) {
  return dir ? read(path.join(dir, 'MEMORY.md')) : '';
}

/** Saves or replaces one topic. Refuses when the index would pass its cap, so it never grows without bound. */
export async function saveMemory(dir, { topic, summary, detail }) {
  if (!dir) throw new Error('This chat has no project memory. Use the global scope.');
  topic = String(topic ?? '').trim().toLowerCase();
  summary = String(summary ?? '').replace(/\s+/g, ' ').trim();
  if (!validTopic.test(topic)) throw new Error('Topic must be a short slug like client-acme or invoicing.');
  if (!summary || summary.length > 200) throw new Error('Summary must be one line of up to 200 characters.');
  const lines = parseIndex(await readIndex(dir));
  const replacing = lines.has(topic);
  lines.set(topic, summary);
  const next = formatIndex(lines);
  if (next.length > INDEX_LIMIT) throw new Error('Memory is full. Merge related topics or forget stale ones (memory_forget), then save again.');
  await atomic(path.join(dir, 'MEMORY.md'), next);
  if (typeof detail === 'string' && detail.trim()) await atomic(path.join(dir, topic + '.md'), detail.trim().slice(0, DETAIL_LIMIT) + '\n');
  return replacing ? 'updated' : 'saved';
}

export async function readMemory(dir, topic) {
  if (!dir || !validTopic.test(String(topic))) return '';
  const summary = parseIndex(await readIndex(dir)).get(topic);
  if (!summary) return '';
  const detail = await read(path.join(dir, topic + '.md'));
  return summary + (detail ? '\n\n' + detail.trim() : '');
}

export async function forgetMemory(dir, topic) {
  if (!dir || !validTopic.test(String(topic))) return false;
  const lines = parseIndex(await readIndex(dir));
  if (!lines.delete(topic)) return false;
  await atomic(path.join(dir, 'MEMORY.md'), formatIndex(lines));
  await rm(path.join(dir, topic + '.md'), { force: true });
  return true;
}

/** Every topic with its detail, for the Settings page. */
export async function listMemory(dir) {
  if (!dir) return [];
  const lines = parseIndex(await readIndex(dir));
  return Promise.all([...lines].map(async ([topic, summary]) => ({ topic, summary, detail: (await read(path.join(dir, topic + '.md'))).trim() })));
}

/** Plain word search over past chats, newest first. Returns short excerpts, not whole chats. */
export async function searchChats(threads, query, { limit = 6, scan = 150, history = readThreadHistory } = {}) {
  const words = String(query ?? '').toLowerCase().split(/\s+/).filter(word => word.length > 1);
  if (!words.length) return [];
  const results = [];
  const recent = [...threads].filter(thread => !thread.gone).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)).slice(0, scan);
  for (const thread of recent) {
    const { items } = await history(thread.id);
    for (const item of items) {
      if (item.kind !== 'user' && item.kind !== 'assistant') continue;
      const text = item.text.toLowerCase();
      const hits = words.filter(word => text.includes(word)).length;
      if (hits < Math.min(words.length, 2) && hits < words.length) continue;
      const at = Math.max(0, text.indexOf(words.find(word => text.includes(word))) - 160);
      results.push({ hits, chat: thread.title || 'Untitled chat', date: thread.updatedAt ? new Date(thread.updatedAt).toISOString().slice(0, 10) : '', who: item.kind === 'user' ? 'You' : 'CommandWork', excerpt: item.text.slice(at, at + 400).replace(/\s+/g, ' ').trim() });
    }
  }
  return results.sort((a, b) => b.hits - a.hits).slice(0, limit).map(({ hits: _hits, ...rest }) => rest);
}
