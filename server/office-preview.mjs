import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

const members = {
  '.docx': /^word\/document\.xml$/,
  '.xlsx': /^xl\/(?:sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/,
  '.pptx': /^ppt\/slides\/slide\d+\.xml$/,
};

export async function readOfficeParts(file) {
  const extension = path.extname(file).toLowerCase();
  const select = members[extension];
  if (!select) return null;
  const bytes = await readFile(file);
  if (bytes.length > 8 * 1024 * 1024) throw new Error('This file is too large to preview.');
  let selected = 0;
  let truncated = false;
  const entries = unzipSync(bytes, {
    filter(entry) {
      if (!select.test(entry.name)) return false;
      if (selected >= 12 || entry.originalSize > 512 * 1024) {
        truncated = true;
        return false;
      }
      selected++;
      return true;
    },
  });
  const parts = Object.entries(entries)
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([name, content]) => ({ name, xml: strFromU8(content) }));
  if (!parts.length) throw new Error('No supported content was found.');
  return { type: extension.slice(1), parts, truncated };
}
