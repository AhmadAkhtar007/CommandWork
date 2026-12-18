import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile, rm, realpath, stat } from 'node:fs/promises';
import { deleteChatFiles } from './command-code.mjs';
import { loadOrSeedProfile } from './profile.mjs';

export const dataRoot = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'CommandWork');
export const defaultWorkspacePath = path.join(dataRoot, 'chats');
const indexPath = path.join(dataRoot, 'projects.json');
let writes = Promise.resolve();

async function read(file, fallback) {
  try { return await readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}
export async function atomic(file, value) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  await mkdir(path.dirname(file), { recursive: true });
  try {
    await writeFile(temporary, value, { flag: 'wx' });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}
function serialized(operation) {
  const pending = writes.then(operation);
  writes = pending.catch(() => {});
  return pending;
}
async function index() {
  const raw = await read(indexPath, '{"projects":[],"threads":[]}');
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value?.projects) && Array.isArray(value?.threads)) return value;
  } catch { /* handled below */ }
  // A corrupted index would otherwise break every action. Keep the bad file for recovery and start clean.
  await rename(indexPath, `${indexPath}.corrupt-${Date.now()}`).catch(() => {});
  return { projects: [], threads: [] };
}
function updateIndex(operation) {
  return serialized(async () => {
    const value = await index();
    const result = operation(value);
    await atomic(indexPath, JSON.stringify(value, null, 2));
    return result;
  });
}
const samePath = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
export function registerProject(cwd, chats, options = {}) {
  if (chats) return Promise.resolve({ id: 'chats', name: 'Chats', path: cwd });
  return updateIndex(({ projects }) => {
    const previous = projects.find(project => samePath(project.path, cwd));
    if (previous) {
      if (typeof options.name === 'string' && options.name.trim()) previous.name = options.name.trim();
      if (Array.isArray(options.folders) && options.folders.length) previous.folders = options.folders;
      if (options.memoryScope === 'default' || options.memoryScope === 'project-only') previous.memoryScope = options.memoryScope;
      if (typeof options.memoryShared === 'boolean') previous.memoryShared = options.memoryShared;
      return previous;
    }
    const project = {
      id: randomUUID(),
      name: (typeof options.name === 'string' && options.name.trim()) || path.basename(cwd) || cwd,
      path: cwd,
      registeredAt: Date.now(),
      folders: Array.isArray(options.folders) && options.folders.length ? options.folders : [cwd],
      ...(options.memoryScope === 'default' || options.memoryScope === 'project-only' ? { memoryScope: options.memoryScope } : {}),
      ...(typeof options.memoryShared === 'boolean' ? { memoryShared: options.memoryShared } : {}),
    };
    projects.push(project);
    return project;
  });
}

export async function updateProjectSettings(id, { name, folders, memoryScope, memoryShared } = {}) {
  const resolvedFolders = [];
  if (Array.isArray(folders)) {
    for (const dir of folders) {
      if (typeof dir !== 'string' || !dir.trim()) continue;
      const resolved = await realpath(dir.trim());
      if (!(await stat(resolved)).isDirectory()) throw new Error(`Folder does not exist: ${dir}`);
      if (!resolvedFolders.some(existing => samePath(existing, resolved))) resolvedFolders.push(resolved);
    }
  }
  return updateIndex(({ projects, threads }) => {
    const project = projects.find(item => item.id === id);
    if (!project) throw new Error('Project not found.');
    if (typeof name === 'string') {
      const trimmed = name.trim();
      if (!trimmed || trimmed.length > 100) throw new Error('Enter a project name of 1–100 characters.');
      project.name = trimmed;
    }
    if (resolvedFolders.length > 0) {
      const nextPrimary = resolvedFolders[0];
      if (!samePath(project.path, nextPrimary)) {
        if (projects.some(item => item.id !== id && samePath(item.path, nextPrimary))) {
          throw new Error('That primary folder already belongs to another project.');
        }
        for (const thread of threads) {
          if (thread.projectId === id && samePath(thread.projectPath, project.path)) {
            thread.projectPath = nextPrimary;
          }
        }
        project.path = nextPrimary;
      }
      project.folders = resolvedFolders;
    }
    if (typeof memoryShared === 'boolean') project.memoryShared = memoryShared;
    if (memoryScope === 'default' || memoryScope === 'project-only') {
      project.memoryScope = memoryScope;
    }
    return project;
  });
}

export async function overview() {
  const [{ projects, threads }, user] = await Promise.all([index(), loadOrSeedProfile()]);
  const flagged = await Promise.all(projects.map(async project => {
    const present = await stat(project.path).then(info => info.isDirectory(), () => false);
    return present ? project : { ...project, missing: true };
  }));
  // Chats opened here carry the resolved path, so send this one resolved too, or the sidebar treats it as a project.
  const chatsPath = await realpath(defaultWorkspacePath).catch(() => defaultWorkspacePath);
  return { user, projects: flagged, threads: threads.filter(thread => !thread.gone), defaultWorkspacePath: chatsPath };
}

export async function allThreads() {
  return (await index()).threads;
}
export async function ownedThreads(project) {
  return (await index()).threads.filter(thread => thread.projectId === project.id);
}
export function setThreadArchived(projectPath, sessionId, archived) {
  return updateIndex(({ threads }) => {
    const thread = threads.find(item => item.id === sessionId && samePath(item.projectPath, projectPath));
    if (!thread) throw new Error('Conversation not found.');
    thread.archived = archived;
  });
}

// Session ids are unique, so match on id alone: the caller's path may not be resolved yet.
export function markThreadGone(_projectPath, sessionId) {
  return updateIndex(({ threads }) => {
    for (const thread of threads) if (thread.id === sessionId) thread.gone = true;
  });
}

export function renameThread(projectPath, sessionId, title) {
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 100) throw new Error('Enter a chat title of 1–100 characters.');
  return updateIndex(({ threads }) => {
    const thread = threads.find(item => item.id === sessionId && samePath(item.projectPath, projectPath));
    if (!thread) throw new Error('Conversation not found.');
    thread.title = title.trim();
    thread.customTitle = true;
  });
}
export function rememberThread(project, sessionId, title, runtimePath = project.path, { provisional = false } = {}) {
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  const isRealTitle = Boolean(cleanTitle) && !/^(untitled session|new chat)$/i.test(cleanTitle);
  return updateIndex(({ threads }) => {
    const previous = threads.find(thread => thread.id === sessionId && thread.projectId === project.id);
    let nextTitle = previous?.title || 'New Chat';
    let nextProvisional = previous?.provisionalTitle ?? false;
    if (previous?.customTitle) {
      nextTitle = previous.title;
      nextProvisional = false;
    } else if (!provisional && isRealTitle) {
      nextTitle = cleanTitle;
      nextProvisional = false;
    } else if (!previous?.title || previous.title === 'New Chat') {
      nextTitle = cleanTitle || 'New Chat';
      nextProvisional = provisional && isRealTitle;
    }
    const info = {
      id: sessionId,
      projectId: project.id,
      projectPath: runtimePath,
      title: nextTitle,
      provisionalTitle: nextProvisional,
      updatedAt: Date.now(),
      ...(previous?.model ? { model: previous.model } : {}),
      ...(previous?.effort ? { effort: previous.effort } : {}),
    };
    if (previous) Object.assign(previous, info);
    else threads.push(info);
  });
}
export async function relinkProject(id, folder) {
  const resolved = await realpath(folder);
  if (!(await stat(resolved)).isDirectory()) throw new Error('Choose a folder.');
  return updateIndex(({ projects, threads }) => {
    const project = projects.find(item => item.id === id);
    if (!project) throw new Error('Project not found.');
    if (projects.some(item => item.id !== id && samePath(item.path, resolved))) throw new Error('That folder already belongs to another project.');
    const oldPath = project.path;
    for (const thread of threads) {
      if (thread.projectId === id && samePath(thread.projectPath, oldPath)) {
        thread.projectPath = resolved;
      }
    }
    project.path = resolved;
    const folders = Array.isArray(project.folders)
      ? project.folders.map(dir => (samePath(dir, oldPath) ? resolved : dir))
      : [resolved];
    project.folders = folders.filter((dir, idx) => folders.findIndex(other => samePath(other, dir)) === idx);
    return project;
  });
}
export function renameProject(id, name) {
  return updateIndex(({ projects }) => {
    const project = projects.find(item => item.id === id);
    if (!project || typeof name !== 'string' || !name.trim() || name.trim().length > 100) throw new Error('Enter a project name of 1–100 characters.');
    project.name = name.trim();
  });
}
export function removeProject(id) {
  return updateIndex((data) => {
    const index = data.projects.findIndex(item => item.id === id);
    if (index === -1) throw new Error('Project not found.');
    data.projects.splice(index, 1);
  });
}
export function tasteFiles(project) {
  return {
    global: project?.memoryScope === 'project-only' ? null : path.join(dataRoot, 'taste.md'),
    project: project?.id && project.id !== 'chats' ? path.join(dataRoot, 'projects', project.id, 'taste.md') : null,
    // Memory travels with Taste so every chat session gets it; sharing is its own project switch.
    memory: { projectId: project?.id ?? 'chats', shared: project?.memoryShared !== false },
  };
}
export async function readTaste(project) {
  const files = tasteFiles(project);
  return { global: files.global ? await read(files.global, '') : '', project: files.project ? await read(files.project, '') : null };
}
export function saveTaste(project, scope, content, expected) {
  if (scope !== "global" && scope !== "project") throw new Error("Invalid Taste scope.");
  const file = tasteFiles(project)[scope];
  if (!file || typeof content !== 'string' || content.length > 24000) throw new Error('Invalid Taste profile.');
  return serialized(async () => {
    if (await read(file, '') !== expected) throw new Error('Taste has changed. Reopen the latest profile.');
    await atomic(file, content);
    return readTaste(project);
  });
}

export async function workspaceLocation(folder) {
  const target = typeof folder === 'string' && folder.trim() ? folder.trim() : defaultWorkspacePath;
  if (target === defaultWorkspacePath) await mkdir(target, { recursive: true });
  const cwd = await realpath(target);
  if (!(await stat(cwd)).isDirectory()) throw new Error('The project path must be a directory.');
  await registerProject(cwd, cwd === await realpath(defaultWorkspacePath).catch(() => null));
  return { cwd };
}

export function saveThreadPrefs(projectPath, sessionId, prefs = {}) {
  if (typeof sessionId !== 'string' || !sessionId) return Promise.resolve();
  return updateIndex(({ threads }) => {
    const thread = threads.find(item => item.id === sessionId && (!projectPath || samePath(item.projectPath, projectPath)));
    if (!thread) return;
    if (typeof prefs.model === 'string' && prefs.model.trim()) thread.model = prefs.model.trim();
    if (typeof prefs.effort === 'string' && prefs.effort.trim()) thread.effort = prefs.effort.trim();
    // Approval mode is kept per chat, except Bypass: reopening a chat should never silently skip approvals.
    if (typeof prefs.mode === 'string') {
      if (prefs.mode.trim() && !/bypass/i.test(prefs.mode)) thread.mode = prefs.mode.trim();
      else delete thread.mode;
    }
  });
}

export async function deleteThread(projectPath, sessionId) {
  if (typeof sessionId !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(sessionId)) {
    throw new Error('Choose a valid conversation.');
  }
  await updateIndex(({ threads }) => {
    const index = threads.findIndex(item => item.id === sessionId && (!projectPath || samePath(item.projectPath, projectPath)));
    if (index === -1) throw new Error('Conversation not found.');
    threads.splice(index, 1);
  });
  await deleteChatFiles(sessionId);
  await rm(path.join(dataRoot, 'pictures', sessionId), { recursive: true, force: true }).catch(() => {});
  return { ok: true };
}
