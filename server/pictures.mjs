// Pictures sent in a chat, saved so they come back when the chat is reopened.
// Command Code may replay only the text of past messages; this copy does not depend on it.
import { mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { atomic, dataRoot } from './work-projects.mjs';

const root = path.join(dataRoot, 'pictures');
const safeId = value => typeof value === 'string' && /^[a-z0-9_-]{1,128}$/i.test(value);
const validPicture = picture => typeof picture?.data === 'string' && /^image\/(png|jpeg|webp|gif)$/.test(picture?.mimeType);

export async function savePictures(sessionId, key, pictures) {
  if (!safeId(sessionId) || !/^[0-9a-f]{1,32}$/.test(key ?? '')) throw new Error('Invalid picture key.');
  const valid = Array.isArray(pictures) ? pictures.filter(validPicture).slice(0, 4) : [];
  if (!valid.length) return { saved: 0 };
  await mkdir(path.join(root, sessionId), { recursive: true });
  await atomic(path.join(root, sessionId, key + '.json'), JSON.stringify(valid.map(({ data, mimeType }) => ({ data, mimeType }))));
  return { saved: valid.length };
}

/** Every saved picture of a chat, by message key. */
export async function loadPictures(sessionId) {
  if (!safeId(sessionId)) return {};
  const folder = path.join(root, sessionId);
  const names = await readdir(folder).catch(() => []);
  const result = {};
  for (const name of names) {
    if (!/^[0-9a-f]{1,32}\.json$/.test(name)) continue;
    try { result[name.slice(0, -5)] = JSON.parse(await readFile(path.join(folder, name), 'utf8')).filter(validPicture); }
    catch { /* Skip a damaged file. */ }
  }
  return result;
}

