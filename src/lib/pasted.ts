// Long pastes travel inside the prompt as <pasted_text> blocks, so the agent reads them and the chat can show them as cards.
const BLOCK = /\n*<pasted_text>\n([\s\S]*?)\n<\/pasted_text>/g;

/** A paste long enough to crowd the composer becomes a card instead. */
export const isLongPaste = (text: string) => text.length > 1200 || text.split('\n').length > 20;

export function withPastes(text: string, pastes: string[] = []) {
  return text + pastes.map(paste => `\n\n<pasted_text>\n${paste}\n</pasted_text>`).join('');
}

export function splitPastes(prompt: string): { text: string; pastes: string[] } {
  const pastes = [...prompt.matchAll(BLOCK)].map(match => match[1]);
  return pastes.length ? { text: prompt.replace(BLOCK, '').trim(), pastes } : { text: prompt, pastes };
}
