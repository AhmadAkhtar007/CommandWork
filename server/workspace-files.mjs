/**
 * Files the panel reads and writes, and attachments staged into a chat, kept inside the chat's folder.
 * Electron's dialog, shell and app are passed in, so tests run it on a temporary folder.
 */
import { readFile, readdir, stat, realpath, mkdir, copyFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readOfficeParts } from './office-preview.mjs';

/** A chat's folder, accepted only when it is one of your chats' folders. */
async function chatFolder(controller, chatPath) {
  if (typeof chatPath !== 'string' || !path.isAbsolute(chatPath)) throw new Error('This chat folder is unavailable.');
  const folder = await realpath(chatPath).catch(() => { throw new Error('This chat folder is unavailable.'); });
  const overview = await controller.dispatch('get-workspace-overview');
  const known = [overview?.defaultWorkspacePath, ...(overview?.projects ?? []).map(item => item.path), ...(overview?.threads ?? []).map(item => item.projectPath)];
  const same = async candidate => candidate && path.relative(await realpath(candidate).catch(() => candidate), folder) === '';
  for (const candidate of known) if (await same(candidate)) return folder;
  throw new Error('This chat folder is unavailable.');
}

export async function handleFiles(payload = {}, { controller, window, dialog, shell, app }) {
  const projectPath = payload.projectPath;
  if (projectPath !== undefined && (typeof projectPath !== 'string' || !path.isAbsolute(projectPath) ||
      !['list', 'read', 'upload', 'write'].includes(payload.action))) throw new Error('Invalid project preview.');
  // The panel names the folder of the chat on screen; the engine may be running another chat, or none.
  const root = projectPath !== undefined ? await realpath(projectPath)
    : payload.chatPath ? await chatFolder(controller, payload.chatPath)
    : (await controller.dispatch('state'))?.cwd;
  // Before any chat has a folder there is simply nothing to list.
  if (!root && payload.action === 'list') return [];
  if (!root) throw new Error('Open a workspace first.');
  if (projectPath !== undefined) {
    const { projects } = await controller.dispatch('get-workspace-overview');
    if (!projects.some(project => path.relative(project.path, root) === '')) throw new Error('This project is unavailable.');
  }
  const target = await realpath(path.resolve(root, payload.file || '.'));
  const relative = path.relative(root, target);
  if ((relative === '..' || relative.startsWith('..' + path.sep)) || path.isAbsolute(relative)) throw new Error('File is outside this workspace.');
  if (payload.action === 'upload') {
    const result = await dialog.showOpenDialog(window, {
      title: 'Add files to project',
      properties: ['openFile', 'multiSelections'],
    });
    if (result.canceled || !result.filePaths.length) return { uploaded: [] };
    const uploaded = [];
    for (const source of result.filePaths) {
      const parsed = path.parse(path.basename(source));
      let dest = path.join(target, parsed.base);
      let attempt = 1;
      while (await stat(dest).then(() => true, () => false)) {
        dest = path.join(target, `${parsed.name}-${attempt++}${parsed.ext}`);
      }
      await copyFile(source, dest);
      uploaded.push(path.basename(dest));
    }
    return { uploaded };
  }
  if (payload.action === 'list') {
    const entries = await readdir(target, { withFileTypes: true });
    return entries.filter(e => !e.name.startsWith('.') && e.name !== 'node_modules').map(e => ({ name: e.name, directory: e.isDirectory(), path: path.relative(root, path.join(target, e.name)) })).sort((a,b) => Number(b.directory)-Number(a.directory) || a.name.localeCompare(b.name));
  }
  const info = await stat(target);
  if (payload.action === 'reveal') {
    shell.showItemInFolder(target);
    return;
  }
  if (payload.action === 'download' && info.isFile()) {
    // Save a copy to Downloads, never overwriting: "Brief.md", then "Brief (1).md", and show it in Explorer.
    const parsed = path.parse(target);
    let dest = path.join(app.getPath('downloads'), parsed.base);
    for (let n = 1; await stat(dest).then(() => true, () => false); n++) dest = path.join(app.getPath('downloads'), `${parsed.name} (${n})${parsed.ext}`);
    await copyFile(target, dest);
    shell.showItemInFolder(dest);
    return { saved: path.basename(dest) };
  }
  if (payload.action === 'open' && info.isFile()) {
    if (/\.(cmd|bat|ps1|psm1|psd1|exe|com|msi|vbs|js|jse|wsf|scr|lnk|url|hta|reg)$/i.test(target)) {
      throw new Error('Use the source preview for scripts and launchable files.');
    }
    const error = await shell.openPath(target);
    if (error) throw new Error(error);
    return;
  }
  if (payload.action === 'read' && info.isDirectory()) {
    return { type: 'directory', content: relative };
  }
  if (payload.action === 'write') {
    if (!info.isFile()) throw new Error('Only existing files can be edited inline.');
    if (typeof payload.content !== 'string') throw new Error('Invalid file content.');
    if (Buffer.byteLength(payload.content, 'utf8') > 8 * 1024 * 1024) throw new Error('File exceeds the 8 MB edit limit.');
    await writeFile(target, payload.content, 'utf8');
    return { ok: true };
  }
  const unavailable = { type: 'unavailable', content: `No inline preview for this file. ${info.size.toLocaleString()} bytes.` };
  if (payload.action !== 'read') throw new Error('Unknown file action.');
  if (!info.isFile() || info.size > 8 * 1024 * 1024) return { ...unavailable, content: 'This file exceeds the 8 MB preview limit.' };
  const extension = path.extname(target).toLowerCase();
  if (['.docx', '.xlsx', '.pptx'].includes(extension)) {
    try {
      return { type: 'office', content: JSON.stringify(await readOfficeParts(target)) };
    } catch {
      return unavailable;
    }
  }
  const mime = { '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.pdf':'application/pdf' }[extension];
  const content = await readFile(target);
  if (mime) return { type: mime, content: 'data:' + mime + ';base64,' + content.toString('base64') };
  const encoding = content[0] === 255 && content[1] === 254 ? 'utf-16le'
    : content[0] === 254 && content[1] === 255 ? 'utf-16be' : 'utf-8';
  let text;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(content);
  } catch {
    return unavailable;
  }
  if (text.includes('\0')) return unavailable;
  return { type: extension === '.md' ? 'markdown' : 'text', content: text };
}

const ATTACHMENT_TYPES = ['txt', 'md', 'csv', 'json', 'pdf', 'docx', 'xlsx', 'pptx'];

export async function handleAttachments(action, payload, { controller, window, dialog }) {
  const extensions = ATTACHMENT_TYPES;
  if (action === 'pick') {
    const result = await dialog.showOpenDialog(window, {
      properties: ['openFile', 'multiSelections'], filters: [{ name: 'Documents', extensions }],
    });
    return result.canceled ? [] : result.filePaths;
  }
  if (action !== 'stage') throw new Error('Unknown attachment action.');
  const state = await controller.dispatch('state');
  if (!state?.cwd || state.cwd !== payload?.cwd || state.running) throw new Error('The active workspace changed.');
  if (!Array.isArray(payload.paths) || !payload.paths.length || payload.paths.length > 10) throw new Error('Attach up to ten files.');
  const files = await Promise.all(payload.paths.map(async (source) => {
    if (typeof source !== 'string' || !path.isAbsolute(source) || !extensions.includes(path.extname(source).slice(1).toLowerCase())) {
      throw new Error('Choose a TXT, Markdown, CSV, JSON, PDF, Word, Excel or PowerPoint file.');
    }
    const info = await stat(source);
    if (!info.isFile() || info.size > 8 * 1024 * 1024) throw new Error('Each attachment must be a file of 8 MB or less.');
    return source;
  }));
  const relative = 'attachments-' + randomUUID();
  const directory = path.join(state.cwd, relative);
  await mkdir(directory);
  try {
    const staged = [];
    for (const [index, source] of files.entries()) {
      const name = `${index + 1}-${path.basename(source)}`;
      await copyFile(source, path.join(directory, name));
      staged.push(relative + '/' + name);
    }
    return staged;
  } catch (error) {
    for (const [index, source] of files.entries()) {
      await rm(path.join(directory, `${index + 1}-${path.basename(source)}`), { force: true });
    }
    await rm(directory).catch(() => {});
    throw error;
  }
}
