import { describe, expect, it } from 'vitest';
import { curatedModes, DEFAULT_MODE, normalizeModeId } from './modes';

// Command Code 1.96's own mode list.
const availableModes = ['default', 'auto-accept', 'bypass', 'dont-ask', 'plan'].map(id => ({ id, name: id }));

describe('modes', () => {
  it('Autopilot is bypass, the mode that never refuses, and Copilot is the default', () => {
    const { options } = curatedModes({ currentModeId: 'default', availableModes });
    expect(options.map(mode => [mode.name, mode.id])).toEqual([['Copilot', 'default'], ['Autopilot', 'bypass']]);
    expect(DEFAULT_MODE).toBe('default');
  });

  it('chats saved in the old dont-ask Autopilot reopen in bypass', () => {
    expect(normalizeModeId('dont-ask')).toBe('bypass');
    expect(curatedModes({ currentModeId: 'dont-ask', availableModes }).current.name).toBe('Autopilot');
  });
});
