import { describe, expect, it } from 'vitest';
import { reservedSpace, sentMessageId } from './pin-scroll';

const chat = [{ id: 'u1', kind: 'user' }, { id: 'a1', kind: 'assistant' }];

describe('scroll on send', () => {
  it('a message you send, in a new or a past chat, is a send', () => {
    expect(sentMessageId([], [{ id: 'u1', kind: 'user' }])).toBe('u1');
    expect(sentMessageId(chat, [...chat, { id: 'u2', kind: 'user' }])).toBe('u2');
  });

  it('opening, switching or loading a chat is not a send', () => {
    expect(sentMessageId([], chat)).toBeUndefined();
    expect(sentMessageId(chat, [{ id: 'x1', kind: 'assistant' }, { id: 'x2', kind: 'user' }, { id: 'x3', kind: 'user' }])).toBeUndefined();
    expect(sentMessageId([{ id: 'u9', kind: 'user' }], [{ id: 'b1', kind: 'assistant' }, { id: 'b2', kind: 'user' }])).toBeUndefined();
  });

  it('reply text arriving is not a send', () => {
    expect(sentMessageId(chat, [...chat, { id: 't1', kind: 'tool' }])).toBeUndefined();
    expect(sentMessageId(chat, chat)).toBeUndefined();
  });

  it('holds room for the reply, shrinking as it grows, gone once the view is full', () => {
    const view = { viewport: 800, rowTop: 2000, gap: 24 };
    expect(reservedSpace({ ...view, contentEnd: 2060 })).toBe(716);
    expect(reservedSpace({ ...view, contentEnd: 2500 })).toBe(276);
    expect(reservedSpace({ ...view, contentEnd: 3200 })).toBe(0);
  });
});
