/** Pictures sent with a message, as ACP image blocks. */
export type Picture = { data: string; mimeType: string };

/**
 * A stable key for a sent message, so its saved pictures can find it again on reopen.
 * Only the words the user typed count: quoted excerpts and attachment paths are cut first,
 * because a reopened chat may show the message with or without them.
 */
export function pictureKey(text: string): string {
  let clean = text;
  for (const marker of ['\n\nSelected excerpts from past conversations (quoted context): ', '\n\nUser attachments (workspace-relative paths): ']) {
    const at = clean.indexOf(marker);
    if (at !== -1) clean = clean.slice(0, at);
  }
  clean = clean.trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0') + clean.length.toString(16);
}

export const pictureUrl = (picture: Picture) => `data:${picture.mimeType};base64,${picture.data}`;

export const isPicture = (file: File) => /^image\/(png|jpeg|webp|gif)$/.test(file.type);

/** Reads pictures for a message: up to four in all, 4 MB each. Throws a plain-language reason otherwise. */
export function readPictures(files: File[], already: number): Promise<Picture[]> {
  if (already + files.length > 4 || files.some(file => file.size > 4 * 1024 * 1024)) {
    return Promise.reject(new Error('Add up to four pictures of 4 MB or less.'));
  }
  return Promise.all(files.map(file => new Promise<Picture>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ data: String(reader.result).split(',')[1], mimeType: file.type });
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  })));
}
