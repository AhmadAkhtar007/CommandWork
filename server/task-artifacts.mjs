import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
export async function scanDocuments(root, prefix = '', depth = 0) {
  const result = new Map();
  for (const entry of await readdir(path.join(root, prefix), { withFileTypes: true }).catch(() => [])) {
    if (entry.name.startsWith('.') || ['node_modules','dist','build','vendor'].includes(entry.name)) continue;
    const file = path.join(prefix, entry.name);
    if (entry.isDirectory()) for (const [key,value] of await scanDocuments(root,file,depth+1)) result.set(key,value);
    else if (entry.isFile()) {
      const info = await stat(path.join(root,file)).catch(() => null);
      if (!info) continue;
      result.set(file, `${info.mtimeMs}:${info.size}`);
    }
  }
  return result;
}
export function changedDocuments(before, after, writtenPaths) {
  const normalize = file => process.platform === 'win32' ? file.replaceAll('\\','/').toLowerCase() : file.replaceAll('\\','/');
  const attributed = writtenPaths && new Set([...writtenPaths].map(normalize));
  return [...after].filter(([file,stamp]) => before.get(file) !== stamp ).sort(([a], [b]) => Number(attributed?.has(normalize(b)) ?? false) - Number(attributed?.has(normalize(a)) ?? false)).map(([file]) => ({path:file,title:path.basename(file)}));
}
