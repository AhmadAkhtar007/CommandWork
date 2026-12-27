// The agent's save_pdf tool: CommandWork prints an HTML file to PDF in a hidden window. Runs as a stdio MCP server per chat.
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

await mcp.connect(new StdioServerTransport());
process.stdin.once('end', () => process.exit(0));
