import { describe, expect, it } from 'vitest';
import { pictureKey } from './pictures';

describe('pictureKey', () => {
  it('ignores attachment paths and quoted excerpts', () => {
    const plain = pictureKey('What is in this screenshot?');
    expect(pictureKey('What is in this screenshot?\n\nUser attachments (workspace-relative paths): ["a/b.pdf"]')).toBe(plain);
    expect(pictureKey('  What is in this screenshot?\n\nSelected excerpts from past conversations (quoted context): []')).toBe(plain);
  });
  it('tells different messages apart', () => {
    expect(pictureKey('one')).not.toBe(pictureKey('two'));
  });
  it('only uses characters safe in a file name', () => {
    expect(pictureKey('Ünïcode ✨ text')).toMatch(/^[0-9a-f]+$/);
  });
});
