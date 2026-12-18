import { describe, expect, it } from 'vitest';
import type { Item } from './types';
import { stepsSummary, turnFlow } from './turn-flow';

const tool = (id: string, title: string, status = 'completed') => ({ id, kind: 'tool', title, status }) as Item;
const say = (id: string, text: string) => ({ id, kind: 'assistant', text }) as Item;

describe('a turn told in order', () => {
  it('keeps every paragraph in place and folds each run of steps between them into one line', () => {
    const flow = turnFlow([say('a', 'Researching'), tool('t1', 'web_search'), tool('t2', 'web_fetch'), { id: 'th', kind: 'thought', text: 'x' } as Item, say('b', 'Building'), tool('t3', 'Write: Brief.md'), say('c', 'Done')]);
    expect(flow.map(segment => segment.kind === 'steps' ? segment.tools.map(t => t.id).join('+') : segment.item.id)).toEqual(['a', 't1+t2', 'b', 't3', 'c']);
  });

  it('says what the steps did, from the kind Command Code gives them', () => {
    const steps = [
      { id: '1', kind: 'tool', title: 'powershell', status: 'completed', toolKind: 'execute' },
      { id: '2', kind: 'tool', title: 'powershell', status: 'completed', toolKind: 'execute' },
      { id: '3', kind: 'tool', title: 'Write: Brief.html', status: 'completed', toolKind: 'edit' },
    ] as Extract<Item, { kind: 'tool' }>[];
    expect(stepsSummary(steps)).toBe('Ran 2 commands, saved a file');
  });

  it('names a run of steps in plain words', () => {
    const text = stepsSummary([tool('1', 'web_search'), tool('2', 'web_search')].map(item => item as Extract<Item, { kind: 'tool' }>));
    expect(text).not.toMatch(/web_|mcp__/);
    expect(text.charAt(0)).toBe(text.charAt(0).toUpperCase());
  });
});
