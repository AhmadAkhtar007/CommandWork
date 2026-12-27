import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import policy from './research-policy';

// Loads the Command Code mod the way Command Code does, with a stand-in for its API.
function hooks() {
  let registered: Record<string, (...args: unknown[]) => unknown> = {};
  policy({ hooks: (h: typeof registered) => { registered = h; }, setActiveTools: () => {}, getAllTools: () => [] } as never);
  return registered;
}

describe('tools', () => {
  it('lets the agent open skills and use every CommandWork file tool', () => {
    const source = readFileSync(path.join(import.meta.dirname, 'office', 'mcp.mjs'), 'utf8');
    const tools = [...source.matchAll(/registerTool\('([a-z_]+)'/g)].map(match => 'mcp__commandwork_files__' + match[1]);
    expect(tools.length).toBeGreaterThan(1);
    for (const toolName of ['activate_skill', ...tools]) expect(hooks().beforeToolCall({ toolName })).toBeUndefined();
    expect(hooks().beforeToolCall({ toolName: 'cron_create' })).toMatchObject({ block: true });
  });
});

describe('system prompt', () => {
  afterEach(() => { delete process.env.COMMANDWORK_HELPER; delete process.env.COMMANDWORK_GLOBAL_MEMORY; });

  it('builds, and keeps the rules that shape every reply', () => {
    const prompt = String(hooks().appendSystemPrompt());
    expect(prompt).toMatch(/^You are CommandWork/);
    for (const rule of ['No em dashes', 'Mermaid', 'desktop_control', 'never in CommandWork itself', 'sends, deletes, buys or submits', 'Never hand-write a binary file', 'ask before installing']) {
      expect(prompt).toContain(rule);
    }
    expect(prompt).not.toMatch(/[—–]/);
    expect(prompt.split(/\s+/).length).toBeLessThan(600);
  });

  it('carries the memory index into every chat, and only the index', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'cw-memory-'));
    writeFileSync(path.join(dir, 'MEMORY.md'), '- [invoicing] Invoices go out on the 1st\n');
    writeFileSync(path.join(dir, 'invoicing.md'), 'Secret detail kept out of the prompt');
    process.env.COMMANDWORK_GLOBAL_MEMORY = dir;
    const prompt = String(hooks().appendSystemPrompt());
    expect(prompt).toContain('- [invoicing] Invoices go out on the 1st');
    expect(prompt).not.toContain('Secret detail');
  });

  it('gives the suggestion helper its own short prompt and no tools', () => {
    process.env.COMMANDWORK_HELPER = 'suggest';
    const h = hooks();
    expect(String(h.appendSystemPrompt())).toMatch(/most likely to send next/);
    expect(h.beforeToolCall({ toolName: 'web_search' })).toEqual({ block: true });
  });
});
