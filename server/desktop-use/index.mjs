import { createWindowsDriver } from './windows-driver.mjs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const SYSTEM = process.env.SystemRoot || 'C:\\Windows';
/** Built into Windows, so never in the Start menu list: name, aliases, and how to start it. */
export const BUILT_INS = [
  { name: 'File Explorer', app: 'explorer', aliases: ['explorer', 'file explorer', 'files', 'windows explorer', 'this pc'], file: path.join(SYSTEM, 'explorer.exe') },
  { name: 'Notepad', app: 'notepad', aliases: ['notepad'], file: path.join(SYSTEM, 'notepad.exe') },
  { name: 'Calculator', app: 'calculatorapp', aliases: ['calculator', 'calc'], uri: 'calculator:' },
  { name: 'Settings', app: 'systemsettings', aliases: ['settings', 'windows settings'], uri: 'ms-settings:' },
  { name: 'Paint', app: 'mspaint', aliases: ['paint', 'mspaint'], file: path.join(SYSTEM, 'system32', 'mspaint.exe') },
  { name: 'Task Manager', app: 'taskmgr', aliases: ['task manager', 'taskmgr'], file: path.join(SYSTEM, 'system32', 'taskmgr.exe') },
  { name: 'Snipping Tool', app: 'snippingtool', aliases: ['snipping tool', 'snip'], uri: 'ms-screenclip:' },
];
const FOLDERS = { home: '', documents: 'Documents', downloads: 'Downloads', desktop: 'Desktop', pictures: 'Pictures', music: 'Music', videos: 'Videos' };
// Opening these would run a program rather than show a file.
const RUNNABLE = /\.(exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|msi|msp|scr|pif|lnk|hta|cpl|reg|jar|appref-ms|url)$/i;

/** A folder, file or web address to open, or an error saying what is accepted. */
export function resolveOpenTarget(raw, home = os.homedir()) {
  const value = typeof raw === 'string' ? raw.trim().replace(/^"|"$/g, '') : '';
  if (!value) throw new Error('Say what to open: a folder (e.g. "Documents"), a file path, or a web address.');
  if (/^https?:\/\//i.test(value)) return { kind: 'url', target: value };
  const known = FOLDERS[value.toLowerCase().replace(/^my\s+/, '').replace(/\s+folder$/, '')];
  const target = known !== undefined ? path.join(home, known) : path.resolve(value.replace(/^~(?=$|[\\/])/, home));
  if (RUNNABLE.test(target)) throw new Error('Programs and scripts can\'t be opened this way. Use desktop_launch for installed apps.');
  return { kind: 'path', target };
}

/** Best match for an app name: exact, then starts-with, then contains. */
export function matchApp(entries, query) {
  const q = query.trim().toLowerCase().replace(/\.exe$/, '');
  const names = entry => [entry.app, entry.name, ...(entry.aliases ?? [])].map(name => name.toLowerCase());
  return entries.find(entry => names(entry).includes(q))
    ?? entries.find(entry => names(entry).some(name => name.startsWith(q)))
    ?? entries.find(entry => names(entry).some(name => name.includes(q)));
}

function startDetached(file, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', shell: false, windowsHide: false });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

const helper = fileURLToPath(new URL('./desktop-use.exe', import.meta.url));
export function createDesktopUse({ driver: raw = createWindowsDriver({ binary: () => helper }), blocked = () => false } = {}) {
  // Apps the user blocked in Settings look restricted everywhere, so the agent can neither see nor touch them.
  const driver = Object.assign(Object.create(raw), {
    windows: async () => (await raw.windows()).map(item => blocked(item) ? { ...item, restricted: true } : item),
  });
  // Each chat keeps its own window, so several chats can work in the background at once.
  // Only mouse and keyboard input (desktop_action) is one at a time, because there is one mouse.
  const permissions = new Map();
  let activeInput;
  let inputOwner;
  function stop(owner) {
    if (owner === undefined) { activeInput?.abort(); permissions.clear(); return; }
    if (inputOwner === owner) activeInput?.abort();
    permissions.delete(owner);
  }

  /** Without the helper's background support (older helpers, tests), fall back to bringing it forward. */
  const sendBehind = (id, front) => (driver.behind ? driver.behind(id, front) : driver.focus(id)).catch(() => {});
  const visible = async () => (await driver.windows()).filter(item => !item.restricted);
  const sameRegion = (a, b) => a && b && ['x', 'y', 'width', 'height'].every(key => a[key] === b[key]);
  /** After a restore or launch, wait until the window has stopped moving and sizing. */
  async function settle(id, ms = 2500) {
    let last;
    for (let waited = 0; waited <= ms; waited += 120) {
      const window = (await visible()).find(item => item.id === id);
      if (!window) return last ?? null;
      if (!window.minimized && sameRegion(window.region, last?.region)) return window;
      last = window;
      await sleep(120);
    }
    return last;
  }
  /** New windows that were not open before, waiting for an app to show one. */
  async function waitForNewWindow(before, matches, ms = 10_000) {
    for (let waited = 0; waited <= ms; waited += 250) {
      const fresh = (await visible()).filter(item => !before.has(item.id));
      const hit = fresh.find(matches) ?? (waited > 3000 ? fresh.find(item => item.focused) : undefined);
      if (hit) return hit;
      await sleep(250);
    }
    return null;
  }
  async function listWindows() {
    if (process.platform !== 'win32') throw new Error('Desktop Use is available on Windows.');
    return (await driver.windows()).filter(window => !window.restricted);
  }
  async function resolveWindow(owner, target = {}, { focusIfNeeded = true } = {}) {
    const current = permissions.get(owner);
    if (current?.paused) {
      throw new Error('Desktop control is paused.');
    }
    let windows = (await driver.windows()).filter(item => !item.restricted);
    let window;
    if (target?.windowId || target?.windowTitle) {
      const needle = typeof target.windowTitle === 'string' ? target.windowTitle.trim().toLowerCase() : '';
      const named = item => item.title?.toLowerCase().includes(needle) || item.app?.toLowerCase().includes(needle);
      window = windows.find(item => target.windowId && item.id === target.windowId)
        ?? (needle ? windows.find(item => item.title?.toLowerCase() === needle || item.app?.toLowerCase() === needle)
          ?? windows.find(item => named(item) && item.focused) ?? windows.find(named) : undefined);
      if (!window) {
        const open = windows.filter(item => !/commandwork/i.test(`${item.title} ${item.app}`)).slice(0, 12).map(item => `"${item.title}" (${item.app})`).join(', ');
        throw new Error(`No open window matching "${target.windowTitle || target.windowId}". Open windows: ${open || 'none'}. If the app isn't running, start it with desktop_launch.`);
      }
    } else if (!current) {
      window = windows.find(item => item.focused && !/commandwork/i.test(`${item.title} ${item.app}`))
        ?? windows.find(item => !/commandwork/i.test(`${item.title} ${item.app}`));
      if (!window) throw new Error('No app window is open. Start one with desktop_launch, or open a folder with desktop_open.');
    } else {
      window = windows.find(item => item.id === current.window.id);
      if (!window) throw new Error('The selected window is no longer open.');
    }
    if (focusIfNeeded && (window.minimized || !window.focused)) {
      await driver.focus(window.id).catch(() => {});
      window = (await settle(window.id)) ?? window;
    }
    const next = { window, paused: false, frame: current?.window?.id === window.id ? current.frame : null, lastAction: current?.lastAction ?? '' };
    permissions.set(owner, next);
    return { current: next, window };
  }
  async function focusWindow(owner, target = {}) {
    const { window } = await resolveWindow(owner, target, { focusIfNeeded: true });
    return { id: window.id, title: window.title, app: window.app };
  }
  async function launchApp(owner, appQuery) {
    if (process.platform !== 'win32') throw new Error('Desktop Use is available on Windows.');
    const query = typeof appQuery === 'string' ? appQuery.trim() : '';
    if (!query) throw new Error('Say which app to launch, e.g. "Notepad" or "File Explorer".');
    const builtIn = matchApp(BUILT_INS, query);
    const installed = builtIn ? null : matchApp(await driver.apps(), query);
    const match = builtIn ?? installed;
    if (match && blocked({ app: match.app, title: match.name })) throw new Error(`The user blocked ${match.name} in Settings. Do not use it; tell the user.`);
    if (!match) {
      throw new Error(`No installed app matching "${query}". Try its name as it appears in the Start menu. To open a folder, file or web page instead, use desktop_open.`);
    }
    const before = new Set((await visible()).map(item => item.id));
    const front = await driver.front?.().catch(() => 0);
    if (builtIn?.uri) await startDetached(path.join(SYSTEM, 'explorer.exe'), [builtIn.uri]);
    else if (builtIn) await startDetached(builtIn.file);
    else await driver.launch(match.app);
    const app = match.app.toLowerCase();
    const opened = await waitForNewWindow(before, item => item.app?.toLowerCase() === app || item.title?.toLowerCase().includes(match.name.toLowerCase()))
      // A single-instance app may reuse a window it already had.
      ?? (await visible()).find(item => item.app?.toLowerCase() === app);
    return { app: match.app, name: match.name, window: opened ? await adopt(owner, opened, front) : null };
  }
  /**
   * Make a newly opened window the one the agent works in, without taking the person's screen:
   * it goes behind their windows and the front goes back to what they were using.
   */
  async function adopt(owner, window, front) {
    await sendBehind(window.id, front);
    const settled = (await settle(window.id)) ?? window;
    permissions.set(owner, { window: settled, paused: false, frame: null, lastAction: '' });
    return { id: settled.id, title: settled.title, app: settled.app };
  }
  async function openTarget(owner, raw) {
    if (process.platform !== 'win32') throw new Error('Desktop Use is available on Windows.');
    const { kind, target } = resolveOpenTarget(raw);
    if (kind === 'path' && !existsSync(target)) throw new Error(`Nothing exists at ${target}. Check the path, or list a folder with desktop_open on its parent.`);
    const before = new Set((await visible()).map(item => item.id));
    const front = await driver.front?.().catch(() => 0);
    await startDetached(path.join(SYSTEM, 'explorer.exe'), [target]);
    const folder = kind === 'path' && statSync(target).isDirectory();
    const label = kind === 'url' ? '' : path.basename(target).toLowerCase();
    const opened = await waitForNewWindow(before, item => !label || item.title?.toLowerCase().includes(label));
    return { target, folder, window: opened ? await adopt(owner, opened, front) : null };
  }
  // Reading and control actions go through UI Automation, so the window stays where it is
  // and the person keeps the mouse, the keyboard and the front.
  async function readUi(owner, target = {}) {
    const { window } = await resolveWindow(owner, target, { focusIfNeeded: false });
    const ax = await driver.axSnapshot(window.id);
    return { title: window.title, app: window.app, text: ax.text, elements: ax.elements };
  }
  const CONTROL_ACTIONS = new Set(['invoke', 'set_value', 'toggle', 'select', 'expand', 'collapse', 'scroll_into_view']);
  async function control(owner, input = {}) {
    const element = Number(input.element);
    if (!Number.isInteger(element) || element < 1) throw new Error('Pass element: the #number from desktop_read_ui.');
    if (!CONTROL_ACTIONS.has(input.action)) throw new Error(`action must be one of: ${[...CONTROL_ACTIONS].join(', ')}.`);
    if (input.action === 'set_value' && typeof input.text !== 'string') throw new Error('set_value needs text.');
    const { window } = await resolveWindow(owner, input, { focusIfNeeded: false });
    const fields = { element, action: input.action, ...(typeof input.name === 'string' && input.name ? { name: input.name } : {}), ...(input.action === 'set_value' ? { text: input.text } : {}) };
    const result = await driver.axAct(window.id, fields);
    const current = permissions.get(owner);
    if (current) current.lastAction = `${input.action} #${element}${result.name ? ` "${result.name}"` : ''}`;
    return { ...result, title: window.title };
  }
  async function capture(owner, forAgent, target = {}) {
    let current = permissions.get(owner);
    let window;
    if (forAgent) {
      // Screenshots work behind other windows; a minimized one is only shown behind them, never brought forward.
      const resolved = await resolveWindow(owner, target, { focusIfNeeded: false });
      if (resolved.window.minimized) {
        await sendBehind(resolved.window.id);
        resolved.window = (await settle(resolved.window.id)) ?? resolved.window;
        resolved.current.window = resolved.window;
      }
      current = resolved.current;
      window = resolved.window;
    } else {
      if (!current) throw new Error('Choose and allow a desktop window first.');
      const windows = (await driver.windows()).filter(item => !item.restricted);
      window = windows.find(item => item.id === current.window.id);
      if (!window || permissions.get(owner) !== current) throw new Error('The selected window is unavailable.');
    }
    let image;
    for (let attempt = 0; ; attempt++) {
      try {
        // The helper wants the area inside the window, not its place on screen.
        image = await driver.screenshot({ x: 0, y: 0, width: window.region.width, height: window.region.height }, { windowId: window.id, maxWidth: 1400 });
        break;
      } catch (error) {
        if (attempt >= 3 || !/changed size|minimized|observe again|covers it|in a moment/i.test(error.message)) throw error;
        if (/minimized|covers it/i.test(error.message)) await sendBehind(window.id);
        await sleep(250 * (attempt + 1));
        window = (await settle(window.id)) ?? window;
        if (forAgent && current) current.window = window;
      }
    }
    if (permissions.get(owner) !== current || (forAgent && current.paused)) throw new Error('Desktop control changed.');
    if (forAgent) current.frame = { region: window.region, width: image.width, height: image.height };
    return { png: Buffer.from(image.png).toString('base64'), width: image.width, height: image.height, title: window.title };
  }
  function normalizeModifiers(raw) {
    if (!Array.isArray(raw) || !raw.length) return undefined;
    return raw.map(m => {
      const low = String(m).toLowerCase();
      if (low === 'ctrl' || low === 'control' || low === 'cmd' || low === 'command') return 'control';
      if (low === 'alt' || low === 'option') return 'option';
      if (low === 'shift') return 'shift';
      return low;
    });
  }
  function translateStep(step, window, frame) {
    const type = step?.type;
    const modifiers = normalizeModifiers(step?.modifiers);
    const scalePoint = (x, y) => {
      if (!frame) throw new Error('Take a desktop_snapshot of this window first, then use coordinates from that image.');
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= frame.width || y >= frame.height) {
        throw new Error(`(${x}, ${y}) is outside the last snapshot, which is ${frame.width} × ${frame.height}. Use coordinates inside it.`);
      }
      return {
        x: Math.floor(x * window.region.width / frame.width),
        y: Math.floor(y * window.region.height / frame.height),
      };
    };
    if (type === 'click' || type === 'double_click' || type === 'triple_click' || type === 'move') {
      const pt = scalePoint(step.x, step.y);
      return { type, ...pt, ...(modifiers ? { modifiers } : {}) };
    }
    if (type === 'scroll') {
      const pt = scalePoint(step.x, step.y);
      const delta_y = Math.min(1200, Math.max(-1200, Number.isInteger(step.delta_y) ? step.delta_y : 0));
      const delta_x = Math.min(1200, Math.max(-1200, Number.isInteger(step.delta_x) ? step.delta_x : 0));
      return { type, ...pt, delta_y, delta_x };
    }
    if (type === 'drag') {
      if (!Array.isArray(step.path) || step.path.length < 2) throw new Error('Drag requires at least 2 points.');
      return { type, path: step.path.map(p => scalePoint(p.x, p.y)) };
    }
    if (type === 'type') {
      if (typeof step.text !== 'string' || step.text.length > 2000) throw new Error('Provide text up to 2000 characters.');
      return { type, text: step.text };
    }
    if (type === 'key') {
      if (typeof step.key !== 'string' || !step.key.trim()) throw new Error('Provide a key name.');
      return { type, key: step.key.trim(), ...(modifiers ? { modifiers } : {}) };
    }
    if (type === 'wait') {
      const ms = Math.min(5000, Math.max(50, Number.isInteger(step.ms) ? step.ms : 300));
      return { type, ms };
    }
    throw new Error(`Unsupported desktop action "${String(type)}".`);
  }
  async function act(owner, payload) {
    if (payload?.windowTitle || payload?.windowId) await resolveWindow(owner, payload);
    else if (!permissions.has(owner)) await resolveWindow(owner, {});
    const current = permissions.get(owner);
    if (current?.paused) throw new Error('Desktop control is paused. Ask the user to resume it.');
    if (activeInput) throw new Error(inputOwner === owner ? 'Another desktop action is still running. Wait a moment, then try again.'
      : 'Another chat is using the mouse and keyboard right now. Use desktop_read_ui and desktop_control, which work in the background, or try again in a moment.');
    const rawSteps = Array.isArray(payload?.actions) ? payload.actions : [payload];
    if (!rawSteps.length || rawSteps.length > 15) throw new Error('Provide 1 to 15 desktop actions.');
    const needsCoords = rawSteps.some(s => ['click', 'double_click', 'triple_click', 'move', 'scroll', 'drag'].includes(s?.type));
    const frame = current.frame;
    if (needsCoords && !frame) {
      throw new Error('Take a desktop_snapshot of this window first, then use coordinates from that image.');
    }
    let windows = (await driver.windows()).filter(item => !item.restricted);
    let window = windows.find(item => item.id === current.window.id);
    if (!window) throw new Error('That window closed. Use desktop_windows to find the right one, or desktop_launch to reopen the app.');
    if (window.minimized || !window.focused) {
      await driver.focus(window.id).catch(() => {});
      window = (await settle(window.id)) ?? window;
      current.window = window;
    }
    // Coordinates are inside the window, so moving it is fine; only a new size makes them wrong.
    if (needsCoords && (frame.region.width !== window.region.width || frame.region.height !== window.region.height)) {
      current.frame = null;
      throw new Error('The window changed size since the last snapshot. Take a new desktop_snapshot and use its coordinates.');
    }
    current.frame = null;
    const inputs = rawSteps.map(step => translateStep(step, window, frame));
    const operation = new AbortController();
    activeInput = operation;
    inputOwner = owner;
    try {
      const result = await driver.input(inputs, { windowId: window.id, signal: operation.signal });
      if (result.completed !== inputs.length) throw new Error(result.error || 'Windows stopped the input.');
      const last = inputs[inputs.length - 1];
      current.lastAction = last.type === 'type' ? 'Typed text' : `${inputs.length} action(s)`;
      return { completed: inputs.length };
    } finally { if (activeInput === operation) { activeInput = undefined; inputOwner = undefined; } }
  }
  return { listWindows, focusWindow, launchApp, openTarget, readUi, control, capture, act, stop, close: async () => { stop(); await driver.close(); } };
}
