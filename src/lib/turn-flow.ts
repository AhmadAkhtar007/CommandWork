import type { Item } from './types';
import { parseSemanticAction, stepLabel } from './tool-label';

type Tool = Extract<Item, { kind: 'tool' }>;
/** A turn told in order, like Claude: what the assistant says, and between it, each run of steps as one line. */
export type Segment = { kind: 'steps'; id: string; tools: Tool[] } | { kind: 'item'; item: Item };

export function turnFlow(items: readonly Item[]): Segment[] {
  const flow: Segment[] = [];
  for (const item of items) {
    if (item.kind === 'thought' || item.kind === 'user') continue;
    const last = flow.at(-1);
    if (item.kind === 'tool') {
      if (last?.kind === 'steps') last.tools.push(item);
      else flow.push({ kind: 'steps', id: item.id, tools: [item] });
    } else flow.push({ kind: 'item', item });
  }
  return flow;
}

const plural = (count: number, one: string, many: string) => count === 1 ? one : many.replace('#', String(count));

/** One plain line for a run of steps: "Searched the web twice, read 2 pages". */
export function stepsSummary(tools: readonly Tool[]) {
  const counts = new Map<string, number>();
  for (const tool of tools) {
    const label = stepLabel(tool.title, 'completed');
    const category = parseSemanticAction(tool.title).category;
    // Command Code says what kind of step it is; the title is only a fallback.
    const kind = tool.toolKind === 'execute' ? 'command'
      : tool.toolKind === 'fetch' ? 'page'
      : tool.toolKind === 'edit' || tool.toolKind === 'delete' || tool.toolKind === 'move' ? 'file'
      : /^Search/i.test(label) ? 'search'
      : /memor|past chats/i.test(label + tool.title) ? 'memory'
      : /^(Saved|Wrote|Edited|Created|Updated|Drafted)\b/.test(label) || category === 'deliverable' ? 'file'
      : /^Read/.test(label) ? (category === 'browser' || category === 'research' ? 'page' : 'read')
      : /desktop_/.test(tool.title) ? 'desktop'
      : category === 'browser' ? 'browser'
      : tool.toolKind === 'read' ? 'read'
      : tool.toolKind === 'search' ? 'look'
      : 'other';
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const words: Record<string, (n: number) => string> = {
    search: n => plural(n, 'searched the web', n === 2 ? 'searched the web twice' : 'searched the web # times'),
    page: n => plural(n, 'read a page', 'read # pages'),
    read: n => plural(n, 'read a file', 'read # files'),
    file: n => plural(n, 'saved a file', 'saved # files'),
    memory: () => 'checked memory',
    desktop: n => plural(n, 'worked in an app', 'worked in apps'),
    browser: () => 'used the browser',
    command: n => plural(n, 'ran a command', 'ran # commands'),
    look: n => plural(n, 'searched files', 'searched files # times'),
    other: n => plural(n, 'took a step', 'took # steps'),
  };
  const text = [...counts].map(([kind, count]) => words[kind](count)).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
