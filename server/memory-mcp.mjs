// The agent's memory tools: save, read and forget facts, and search past chats. Runs as a stdio MCP server per chat.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { forgetMemory, memoryDir, readMemory, saveMemory, searchChats } from './memory.mjs';
import { allThreads } from './work-projects.mjs';

const [projectId = 'chats', shared = '1'] = process.argv.slice(2);
const dirs = { global: shared === '1' ? memoryDir('global') : null, project: memoryDir('project', projectId) };
const scopes = Object.keys(dirs).filter(key => dirs[key]);
const scope = z.enum(scopes.length ? scopes : ['global']).describe('global: about the user and their business. project: only this project.');
const text = value => ({ content: [{ type: 'text', text: value }] });
const failure = error => ({ isError: true, content: [{ type: 'text', text: error.message }] });
const mcp = new McpServer({ name: 'commandwork_memory', version: '1.0.0' });

mcp.registerTool('memory_save', {
  description: 'Remember a lasting fact about the user, a client, their business or a decision, for future chats. Save when the user says "remember", or when you learn something durable that will matter again. Never save one-off details, chit-chat, secrets or passwords. Saving an existing topic replaces it, so update rather than duplicate. The summary goes into every future chat; put longer detail in detail.',
  inputSchema: {
    scope,
    topic: z.string().describe('Short slug, e.g. client-acme, invoicing, newsletter'),
    summary: z.string().describe('One line, under 200 characters'),
    detail: z.string().optional().describe('Optional longer notes, read only when needed'),
  },
}, async input => {
  try { return text(`Memory ${await saveMemory(dirs[input.scope], input)}: ${input.topic}.`); } catch (error) { return failure(error); }
});
mcp.registerTool('memory_read', {
  description: 'Read the full notes behind a topic listed in Memory. Use it when a task needs that detail.',
  inputSchema: { scope, topic: z.string() },
}, async input => text(await readMemory(dirs[input.scope], input.topic) || 'No such topic.'));
mcp.registerTool('memory_forget', {
  description: 'Forget a topic that is wrong, stale, or that the user asks you to forget.',
  inputSchema: { scope, topic: z.string() },
}, async input => text(await forgetMemory(dirs[input.scope], input.topic) ? `Forgot ${input.topic}.` : 'No such topic.'));
mcp.registerTool('chats_search', {
  description: 'Search earlier chats with the user for past work, decisions or context, e.g. "pricing tier decision". Returns short excerpts with the chat title and date.',
  inputSchema: { query: z.string() },
}, async input => {
  try {
    const threads = (await allThreads()).filter(thread => shared === '1' || thread.projectId === projectId);
    const found = await searchChats(threads, input.query);
    return text(found.length ? JSON.stringify(found) : 'Nothing found in earlier chats.');
  } catch (error) { return failure(error); }
});

await mcp.connect(new StdioServerTransport());
