import { describe, expect, it } from 'vitest';
import { isLongPaste, splitPastes, withPastes } from './pasted';

describe('pasted text', () => {
  it('round-trips pastes through the prompt', () => {
    const prompt = withPastes('Follow this.', ['line one\nline two', 'second']);
    expect(splitPastes(prompt)).toEqual({ text: 'Follow this.', pastes: ['line one\nline two', 'second'] });
  });
  it('leaves ordinary prompts alone', () => {
    expect(splitPastes('hello')).toEqual({ text: 'hello', pastes: [] });
  });
  it('only treats long text as a paste card', () => {
    expect(isLongPaste('short')).toBe(false);
    expect(isLongPaste('x\n'.repeat(30))).toBe(true);
  });
});
