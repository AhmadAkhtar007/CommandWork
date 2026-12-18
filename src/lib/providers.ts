// Model → provider matching, following the Command Code desktop app.
const LABELS: Record<string, string> = {
  anthropic: 'Anthropic', deepseek: 'DeepSeek', google: 'Google', inclusionai: 'InclusionAI', meituan: 'Meituan',
  meta: 'Meta', minimax: 'MiniMax', mistral: 'Mistral', moonshotai: 'Moonshot', nvidia: 'NVIDIA', openai: 'OpenAI',
  poolside: 'Poolside', qwen: 'Qwen', sakana: 'Sakana', stepfun: 'StepFun', tencent: 'Tencent',
  thinkingmachines: 'Thinking Machines', xai: 'xAI', xiaomi: 'Xiaomi', 'z-ai': 'Z.ai',
};
const ALIASES: Record<string, string> = { minimaxai: 'minimax', 'zai-org': 'z-ai', 'x-ai': 'xai', zai: 'z-ai', moonshot: 'moonshotai' };
const MARK_FOR: Record<string, string> = {
  anthropic: 'anthropic', deepseek: 'deepseek', google: 'google', inclusionai: 'inclusionai', meituan: 'meituan',
  meta: 'meta', minimax: 'minimax', moonshotai: 'moonshot', nvidia: 'nvidia', openai: 'openai', poolside: 'poolside',
  qwen: 'qwen', stepfun: 'stepfun', tencent: 'tencent', xai: 'xai', xiaomi: 'xiaomi', 'z-ai': 'zai',
};
const NAME_PATTERNS: [RegExp, string][] = [
  [/^claude/i, 'anthropic'], [/^(gpt|o\d)|codex/i, 'openai'], [/^qwen/i, 'qwen'], [/^deepseek/i, 'deepseek'],
  [/^(gemini|gemma)/i, 'google'], [/^llama/i, 'meta'], [/^kimi/i, 'moonshotai'], [/^glm/i, 'z-ai'],
  [/^grok/i, 'xai'], [/^minimax/i, 'minimax'], [/^mimo/i, 'xiaomi'],
];
const PRODUCT_MARKS: [RegExp, string][] = [[/claude/i, 'claude'], [/gemini/i, 'gemini'], [/codex/i, 'codex']];

export type ModelProvider = { key: string; label: string; mark: string | null; letter: string };

export function providerFor(name: string, value?: string): ModelProvider {
  const id = (value ?? '').toLowerCase();
  const slash = id.indexOf('/');
  let key = slash > 0 ? id.slice(0, slash).slice(id.lastIndexOf(':', slash) + 1) : '';
  key = ALIASES[key] ?? key;
  if (!LABELS[key]) {
    const tail = id.slice(id.lastIndexOf('/') + 1);
    key = NAME_PATTERNS.find(([test]) => test.test(tail) || test.test(name))?.[1] ?? '';
  }
  const text = `${id} ${name}`;
  const mark = PRODUCT_MARKS.find(([test]) => test.test(text))?.[1] ?? MARK_FOR[key] ?? null;
  return { key, label: LABELS[key] ?? 'Other', mark, letter: (name.trim() || key || '?').charAt(0).toUpperCase() };
}
