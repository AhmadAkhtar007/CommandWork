import type { Item } from './types';

/** The open chat as plain text, so a side question can be about it. */
export function chatContext(items: Item[]) {
  return items.flatMap(item => item.kind === 'user' ? [`User: ${item.text}`] : item.kind === 'assistant' ? [`Assistant: ${item.text}`] : []).join('\n\n');
}
