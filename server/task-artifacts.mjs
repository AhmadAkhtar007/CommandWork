import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
export async function scanDocuments(root, prefix = '', depth = 0) {
  const entries = await readdir(path.join(root, prefix), { withFileTypes: true }).catch(() => []);
  // Checked side by side: one at a time takes seconds in a folder with thousands of files, and every message waits for it.
  const found = await Promise.all(entries.map(async entry => {
    if (entry.name.startsWith('.') || ['node_modules','dist','build','vendor'].includes(entry.name)) return [];
    const file = path.join(prefix, entry.name);
    if (entry.isDirectory()) return [...await scanDocuments(root,file,depth+1)];
    if (!entry.isFile()) return [];
    const info = await stat(path.join(root,file)).catch(() => null);
    return info ? [[file, `${info.mtimeMs}:${info.size}`]] : [];
  }));
  return new Map(found.flat());
}
export function changedDocuments(before, after, writtenPaths) {
  const normalize = file => process.platform === 'win32' ? file.replaceAll('\\','/').toLowerCase() : file.replaceAll('\\','/');
  const attributed = writtenPaths && new Set([...writtenPaths].map(normalize));
  return [...after].filter(([file,stamp]) => before.get(file) !== stamp ).sort(([a], [b]) => Number(attributed?.has(normalize(b)) ?? false) - Number(attributed?.has(normalize(a)) ?? false)).map(([file]) => ({path:file,title:path.basename(file)}));
}
