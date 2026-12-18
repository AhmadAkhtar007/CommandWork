import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const [endpoint, token] = process.argv.slice(2);
const mcp = new McpServer({ name: 'commandwork_desktop', version: '1.0.0' });
async function call(action, body) {
  const response = await fetch(endpoint + '/desktop/' + action, {
    method: 'POST', headers: { Authorization: token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(75000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(String(result));
  return result;
}
function failure(error) { return { isError: true, content: [{ type: 'text', text: error.message }] }; }
mcp.registerTool('desktop_windows', {
  description: 'List open app windows on the Windows desktop (title, app, minimized, focused). Use it to find a window before snapshotting or focusing it.',
  inputSchema: {},
}, async () => {
  try {
    const windows = await call('windows');
    return { content: [{ type: 'text', text: JSON.stringify(windows.map(w => ({ id: w.id, title: w.title, app: w.app, minimized: Boolean(w.minimized), focused: Boolean(w.focused) }))) }] };
  } catch (error) { return failure(error); }
});
mcp.registerTool('desktop_focus', {
  description: 'Restore (if minimized) and bring an open Windows application window to the foreground.',
  inputSchema: { windowTitle: z.string().optional(), windowId: z.string().optional() },
}, async input => {
  try {
    const win = await call('focus', input);
    return { content: [{ type: 'text', text: `Focused "${win.title}" (${win.app}).` }] };
  } catch (error) { return failure(error); }
});
mcp.registerTool('desktop_launch', {
  description: 'Start an app by name and make its window the one you work in. Covers Start-menu apps and Windows built-ins (File Explorer, Notepad, Calculator, Settings, Paint, Task Manager, Snipping Tool). Waits for the window to appear.',
  inputSchema: { app: z.string().describe('App name, e.g. "Gemini", "File Explorer", "Word"') },
}, async input => {
  try {
    const res = await call('launch', input);
    return { content: [{ type: 'text', text: res.window
      ? `Launched ${res.name}; its window "${res.window.title}" opened behind the user's windows and is selected. Read it with desktop_read_ui.`
      : `Started ${res.name}, but no window appeared yet. Wait a moment, then check desktop_windows.` }] };
  } catch (error) { return failure(error); }
});
mcp.registerTool('desktop_open', {
  description: 'Open a folder in File Explorer, a file in its default app, or a web address in the default browser, and select the window that opens. Accepts known folders by name: Documents, Downloads, Desktop, Pictures, Music, Videos, Home. Programs and scripts are refused; use desktop_launch for apps.',
  inputSchema: { target: z.string().describe('e.g. "Documents", "C:\\Users\\me\\report.docx", "https://example.com"') },
}, async input => {
  try {
    const res = await call('open', input);
    return { content: [{ type: 'text', text: res.window
      ? `Opened ${res.target}; window "${res.window.title}" opened behind the user's windows and is selected. Read it with desktop_read_ui.`
      : `Opened ${res.target}. Its window may already have been open; check desktop_windows.` }] };
  } catch (error) { return failure(error); }
});
mcp.registerTool('desktop_read_ui', {
  description: 'Read text and controls of a Windows app window through UI Automation, in the background (the window is not brought to the front). Each control is numbered #n; pass that number to desktop_control.',
  inputSchema: { windowTitle: z.string().optional(), windowId: z.string().optional() },
}, async input => {
  try {
    const res = await call('read_ui', input);
    return { content: [{ type: 'text', text: `UI tree for "${res.title}" (${res.elements} elements):\n${res.text || '(empty)'}` }] };
  } catch (error) { return failure(error); }
});
mcp.registerTool('desktop_control', {
  description: 'Operate a control from desktop_read_ui in the background, without the mouse, the keyboard or bringing the window forward, so the user can keep working. action: invoke (press a button, menu item or link), set_value (replace the text of a field), toggle (checkbox), select (list or tab item), expand / collapse (menus, tree items, combo boxes), scroll_into_view. Pass the control #number as element and its name to guard against the UI changing. If a control does not support the action, fall back to desktop_snapshot and desktop_action.',
  inputSchema: {
    element: z.number().int().min(1), action: z.enum(['invoke', 'set_value', 'toggle', 'select', 'expand', 'collapse', 'scroll_into_view']),
    text: z.string().optional(), name: z.string().optional(), windowTitle: z.string().optional(), windowId: z.string().optional(),
  },
}, async input => {
  try {
    const res = await call('control', input);
    return { content: [{ type: 'text', text: `Done: ${input.action} on #${res.element}${res.name ? ` "${res.name}"` : ''} in "${res.title}". Call desktop_read_ui to see the result.` }] };
  } catch (error) { return failure(error); }
});
mcp.registerTool('desktop_snapshot', {
  description: 'Restore (if minimized) and capture a screenshot of a Windows app window. Pass windowTitle (e.g. "Notepad") or windowId to target a specific window.',
  inputSchema: { windowTitle: z.string().optional(), windowId: z.string().optional() },
}, async input => {
  try {
    const result = await call('snapshot', input);
    return { content: [{ type: 'image', mimeType: 'image/png', data: result.png },
      { type: 'text', text: `Window "${result.title ?? 'selected'}" screenshot: ${result.width} × ${result.height} pixels. Click coordinates are in this image's pixels.` }] };
  } catch (error) { return failure(error); }
});
const singleActionSchema = z.object({
  type: z.enum(['click', 'double_click', 'triple_click', 'move', 'scroll', 'drag', 'type', 'key', 'wait']),
  x: z.number().int().optional(),
  y: z.number().int().optional(),
  delta_y: z.number().int().optional(),
  delta_x: z.number().int().optional(),
  path: z.array(z.object({ x: z.number().int(), y: z.number().int() })).optional(),
  text: z.string().max(2000).optional(),
  key: z.string().optional(),
  modifiers: z.array(z.enum(['ctrl', 'control', 'shift', 'alt', 'option'])).optional(),
  ms: z.number().int().optional(),
});
mcp.registerTool('desktop_action', {
  description: 'Perform one action or a batch of up to 15 in the selected app window (or the one named by windowTitle). Supports click/double_click/triple_click, move, scroll, drag, type, key (with modifiers like ctrl/shift/alt), and wait. Coordinates come from the latest desktop_snapshot of that window; keys and typing need no snapshot.',
  inputSchema: {
    windowTitle: z.string().optional(),
    windowId: z.string().optional(),
    type: singleActionSchema.shape.type.optional(),
    x: singleActionSchema.shape.x,
    y: singleActionSchema.shape.y,
    delta_y: singleActionSchema.shape.delta_y,
    delta_x: singleActionSchema.shape.delta_x,
    path: singleActionSchema.shape.path,
    text: singleActionSchema.shape.text,
    key: singleActionSchema.shape.key,
    modifiers: singleActionSchema.shape.modifiers,
    ms: singleActionSchema.shape.ms,
    actions: z.array(singleActionSchema).max(15).optional(),
  },
}, async input => {
  try {
    const res = await call('action', input);
    return { content: [{ type: 'text', text: `Completed ${res.completed} action(s). Take a desktop_snapshot to check the result before the next click.` }] };
  } catch (error) { return failure(error); }
});
await mcp.connect(new StdioServerTransport());
