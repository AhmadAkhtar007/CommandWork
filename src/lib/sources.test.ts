import { describe, expect, it } from 'vitest';
import { splitSources } from './sources';

describe('splitSources', () => {
  it('pulls a trailing Sources line into pills', () => {
    const { body, sources } = splitSources('Done.\n\nSources: [A](https://a.com/x), [B](https://www.b.org)');
    expect(body).toBe('Done.');
    expect(sources.map(s => s.url)).toEqual(['https://a.com/x', 'https://www.b.org']);
  });
  it('handles a bold heading with a list', () => {
    const { sources } = splitSources('Text\n\n**Sources:**\n- [A](https://a.com)\n- [B](https://b.com)');
    expect(sources).toHaveLength(2);
  });
  it('leaves inline links alone', () => {
    const text = 'See [A](https://a.com) for more.';
    expect(splitSources(text)).toEqual({ body: text, sources: [] });
  });
});
