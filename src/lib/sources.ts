export type Source = { title: string; url: string };
const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

/** Pulls a trailing "Sources:" line (or a "Sources" heading with a list of links) out of a reply so it can render as pills. */
export function splitSources(text: string): { body: string; sources: Source[] } {
  const match = /(?:^|\n)[ \t]*(?:#{1,6}[ \t]*|\*\*)?Sources?:?(?:\*\*)?:?[ \t]*((?:\n?[ \t]*(?:[-*][ \t]+)?\[[^\]]+\]\(https?:\/\/[^)\s]+\)[ \t,;·|]*)+)[ \t]*$/i.exec(text);
  if (!match) return { body: text, sources: [] };
  const sources = [...match[1].matchAll(LINK)].map(([, title, url]) => ({ title, url }));
  return sources.length ? { body: text.slice(0, match.index).trimEnd(), sources } : { body: text, sources: [] };
}
