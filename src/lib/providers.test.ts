import { describe, expect, it } from 'vitest';
import { providerFor } from './providers';

describe('providerFor', () => {
  it('reads the vendor prefix of the id', () => {
    expect(providerFor('V4 Pro', 'deepseek/deepseek-v4-pro')).toMatchObject({ label: 'DeepSeek', mark: 'deepseek' });
    expect(providerFor('M3', 'minimaxai/minimax-m3')).toMatchObject({ label: 'MiniMax', mark: 'minimax' });
  });

  it('falls back to the model name', () => {
    expect(providerFor('Kimi K3', 'kimi-k3')).toMatchObject({ label: 'Moonshot', mark: 'moonshot' });
    expect(providerFor('GLM-5.3 Flash', 'glm-5.3-flash')).toMatchObject({ label: 'Z.ai', mark: 'zai' });
    expect(providerFor('Claude Opus', 'claude-opus')).toMatchObject({ label: 'Anthropic', mark: 'claude' });
  });

  it('gives unknown models a letter', () => {
    expect(providerFor('Mystery', 'mystery-1')).toMatchObject({ label: 'Other', mark: null, letter: 'M' });
  });
});
