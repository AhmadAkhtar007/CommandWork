import path from 'node:path';
import { mkdir, readFile, realpath, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { AcpSession } from './acp.mjs';
import { atomic, dataRoot, readTaste, saveTaste } from './work-projects.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const correction = /\b(?:prefer|instead|next time|from now on|remember|always|never|too (?:long|formal|verbose)|less formal|more concise)\b/i;
const global = /\b(?:all (?:my )?(?:workspaces|projects|work)|across (?:all |my )?(?:workspaces|projects)|globally)\b/i;

async function document(cwd, file) {
  if (typeof file !== 'string' || !/\.md$/i.test(file)) return null;
  try {
    const target = await realpath(path.resolve(cwd, file));
    const relative = path.relative(await realpath(cwd), target);
    if (relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) return null;
    const info = await stat(target);
    return info.isFile() && info.size <= 48_000 ? await readFile(target, 'utf8') : null;
  } catch { return null; }
}

function changedPassages(before, after) {
  const a = before.split('\n');
  const b = after.split('\n');
  let start = 0;
  while (start < Math.min(a.length, b.length) && a[start] === b[start]) start++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a[a.length - end - 1] === b[b.length - end - 1]) end++;
  return { before: a.slice(start, a.length - end).join('\n').slice(0, 3500), after: b.slice(start, b.length - end).join('\n').slice(0, 3500) };
}

export function createTasteLearner({ launch, emit }) {
  const seen = new Set();
  const undo = new Map();
  let queue = Promise.resolve();
  const snapshots = project => path.join(dataRoot, 'taste-evidence', project.id + '.json');
  async function baselines(project) {
    try { return JSON.parse(await readFile(snapshots(project), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  }
  async function saveBaselines(project, files) {
    await mkdir(path.dirname(snapshots(project)), { recursive: true });
    await atomic(snapshots(project), JSON.stringify(Object.fromEntries(Object.entries(files).slice(-15))));
  }
  async function learn(project, scope, evidence) {
    const key = digest(JSON.stringify([project.id, scope, evidence]));
    if (seen.has(key)) return false;
    seen.add(key);
    const existing = (await readTaste(project))[scope];
    if (existing === null) return false;
    const folder = path.join(dataRoot, 'taste-learner');
    await mkdir(folder, { recursive: true });
    const agent = new AcpSession(folder, launch, [], 'chats', { learner: true });
    let answer = '';
    try {
      await agent.connect();
      agent.on('update', update => {
        if (update.sessionUpdate === 'agent_message_chunk') answer += update.content?.text ?? '';
      });
      const result = await agent.prompt(JSON.stringify({ existing: existing.slice(-10000), evidence }));
      if (result?.stopReason !== 'end_turn') throw new Error('Taste analysis did not finish.');
      const output = JSON.parse(answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
      if (typeof output.rule !== 'string' || !output.rule.trim()) return false;
      const rule = output.rule.trim();
      if (rule.length > 350 || /[\r\n<>]/.test(rule) || existing.toLowerCase().includes(rule.toLowerCase())) return false;
      const previous = typeof output.replace === 'string' && existing.split('\n').includes('- ' + output.replace)
        ? existing.split('\n').map(line => line === '- ' + output.replace ? '- ' + rule : line).join('\n')
        : null;
      const next = previous ?? (existing.trimEnd() || '# Taste') + '\n\n- ' + rule + '\n';
      await saveTaste(project, scope, next, existing);
      const id = digest(next);
      undo.clear();
      undo.set(id, { project, scope, next, existing });
      emit?.({ kind: 'tasteLearned', data: { id, scope, project: project.name, rule } });
      return true;
    } catch (error) {
      seen.delete(key);
      throw error;
    } finally { agent.close(); }
  }
  function enqueue(project, scope, evidence) {
    const result = queue.then(() => learn(project, scope, evidence));
    queue = result.catch(() => {});
    return result;
  }
  return {
    observe(project, text) {
      const input = typeof text === 'string' ? text.split('\n\nUser attachments')[0].split('\n\nSelected excerpts')[0].slice(0, 3500) : '';
      if (!correction.test(input)) return;
      if (project.id === 'chats' && !global.test(input)) return;
      void enqueue(project, global.test(input) ? 'global' : 'project', { correction: input }).catch(() => {});
    },
    async capture(project, cwd, outputs) {
      if (project.id === 'chats') return;
      const files = await baselines(project);
      let changed = false;
      for (const { path: file } of outputs.slice(0, 30)) {
        const value = await document(cwd, file);
        if (value === null) continue;
        files[file] = value;
        changed = true;
      }
      if (changed) await saveBaselines(project, files);
    },
    async edit(project, cwd, file, before, after) {
      if (typeof before !== 'string' || typeof after !== 'string' || after.length > 48_000) {
        throw new Error('Edit a Markdown file of up to 48 KB.');
      }
      if (await document(cwd, file) !== before) throw new Error('The file changed. Reopen it before saving.');
      const target = await realpath(path.resolve(cwd, file));
      await atomic(target, after);
      if (project.id !== 'chats' && before !== after) {
        void enqueue(project, 'project', { revision: changedPassages(before, after), file: path.basename(file) }).catch(() => {});
      }
      return { saved: true };
    },
    async review(project, cwd, file) {
      if (project.id === 'chats') throw new Error('Open a project to learn from its deliverables.');
      const files = await baselines(project);
      const before = Object.hasOwn(files, file) ? files[file] : null;
      const after = await document(cwd, file);
      if (before === null || after === null) throw new Error('Choose a Markdown deliverable generated in this project.');
      if (before === after) return { learned: false, unchanged: true };
      const learned = await enqueue(project, 'project', { revision: changedPassages(before, after), file: path.basename(file) });
      files[file] = after;
      await saveBaselines(project, files);
      return { learned };
    },
    async undo(id) {
      const entry = undo.get(id);
      if (!entry) throw new Error('This Taste update is no longer available to undo.');
      const result = await saveTaste(entry.project, entry.scope, entry.existing, entry.next);
      undo.delete(id);
      return result;
    },
  };
}
