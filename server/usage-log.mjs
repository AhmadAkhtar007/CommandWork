// A small local log of finished tasks, kept on this PC only, so Settings can chart usage over time.
import { appendFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { dataRoot } from './work-projects.mjs';

const file = path.join(dataRoot, 'usage-log.jsonl');

export async function logTask(entry) {
  const line = {
    at: Date.now(),
    model: typeof entry.model === 'string' ? entry.model : '',
    project: typeof entry.project === 'string' ? entry.project : '',
    tokens: Math.max(0, Math.round(Number(entry.tokens) || 0)),
    ms: Math.max(0, Math.round(Number(entry.ms) || 0)),
    files: Math.max(0, Math.round(Number(entry.files) || 0)),
    ok: entry.ok !== false,
  };
  await appendFile(file, JSON.stringify(line) + '\n').catch(() => {});
}

/** Totals plus a per-day series for the last `days` days, split by model and by project. */
export function summarize(lines, { days = 30, now = Date.now() } = {}) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const dayKey = time => { const d = new Date(time); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const series = [];
  for (let i = 0; i < days; i++) { const d = new Date(start); d.setDate(d.getDate() + i); series.push({ day: dayKey(d), byModel: {}, byProject: {} }); }
  const index = new Map(series.map((entry, i) => [entry.day, i]));
  const totals = { tasks: 0, tokens: 0, ms: 0, files: 0 };
  for (const line of lines) {
    if (!line || typeof line.at !== 'number' || line.at < start.getTime()) continue;
    totals.tasks++;
    totals.tokens += line.tokens || 0;
    totals.ms += line.ms || 0;
    totals.files += line.files || 0;
    const entry = series[index.get(dayKey(line.at))];
    if (!entry) continue;
    const model = line.model || 'Other';
    const project = line.project || 'Chats';
    entry.byModel[model] = (entry.byModel[model] ?? 0) + (line.tokens || 0);
    entry.byProject[project] = (entry.byProject[project] ?? 0) + (line.tokens || 0);
  }
  return { days, totals, series };
}

export async function usageStats(options) {
  const text = await readFile(file, 'utf8').catch(() => '');
  const lines = text.split('\n').filter(Boolean).map(line => { try { return JSON.parse(line); } catch { return null; } });
  return summarize(lines, options);
}
