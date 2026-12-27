// CommandWork's file and access tools: save_pdf prints an HTML file to PDF in a hidden window; request_access asks
// the user once, up front, for what a task needs. Runs as a stdio MCP server per chat.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const [endpoint, token] = process.argv.slice(2);
const mcp = new McpServer({ name: 'commandwork_files', version: '1.0.0' });

mcp.registerTool('save_pdf', {
  description: 'Turn a local HTML file into a PDF, the way a browser prints it (backgrounds on, CSS @page size and margins respected). Use it for every PDF you make.',
  inputSchema: {
    html: z.string().describe('Absolute path of the .html file to print'),
    pdf: z.string().describe('Absolute path of the .pdf file to write'),
  },
}, async input => {
  try {
    const response = await fetch(endpoint + '/pdf', {
      method: 'POST', headers: { Authorization: token, 'Content-Type': 'application/json' },
      body: JSON.stringify(input), signal: AbortSignal.timeout(120000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(String(result));
    return { content: [{ type: 'text', text: `Saved ${input.pdf} (${result.pages} pages).` }] };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error.message }] };
  }
});

mcp.registerTool('request_access', {
  description: 'Call this once before starting a task that will use folders outside this chat\'s folder, or connector apps, so the user approves them all in one step instead of being interrupted mid-task. List only what the task clearly needs. Skip it when everything happens inside this chat\'s folder. If something new comes up later, call it again with just that. Deletes are always confirmed separately.',
  inputSchema: {
    apps: z.array(z.string()).optional().describe('Connector names exactly as they appear in your tool names (the part between mcp__ and __), e.g. gmail'),
    folders: z.array(z.string()).optional().describe('Absolute paths of folders outside this chat\'s folder, e.g. C:\\Users\\me\\Downloads'),
  },
}, async input => {
  try {
    const response = await fetch(endpoint + '/access', {
      method: 'POST', headers: { Authorization: token, 'Content-Type': 'application/json' },
      body: JSON.stringify(input), signal: AbortSignal.timeout(30 * 60_000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(String(result));
    return { content: [{ type: 'text', text: result.granted ? 'Allowed. Go ahead.' : 'The user did not allow this. Do the task without it, or ask them in chat what to do instead.' }] };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error.message }] };
  }
});

await mcp.connect(new StdioServerTransport());
process.stdin.once('end', () => process.exit(0));
