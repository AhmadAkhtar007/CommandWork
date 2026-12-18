// Settings the server enforces: whether the agent may use the browser and the desktop, and which apps it must never touch.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { atomic, dataRoot } from './work-projects.mjs';

const file = path.join(dataRoot, 'settings.json');
const DEFAULTS = { browser: true, desktop: true, blockedApps: [] };
let current;

export function getSettings() {
  if (current) return current;
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    current = {
      browser: saved.browser !== false,
      desktop: saved.desktop !== false,
      blockedApps: Array.isArray(saved.blockedApps) ? saved.blockedApps.filter(app => typeof app === 'string' && app.trim()).slice(0, 50) : [],
    };
  } catch { current = { ...DEFAULTS }; }
  return current;
}

export async function saveSettings(patch = {}) {
  const next = { ...getSettings() };
  if (typeof patch.browser === 'boolean') next.browser = patch.browser;
  if (typeof patch.desktop === 'boolean') next.desktop = patch.desktop;
  if (Array.isArray(patch.blockedApps)) {
    next.blockedApps = [...new Set(patch.blockedApps.map(app => String(app).trim()).filter(Boolean))].slice(0, 50);
  }
  current = next;
  await atomic(file, JSON.stringify(next));
  return next;
}

/** True when a window's app or title names an app the user blocked. */
export function isBlocked(window, blocked = getSettings().blockedApps) {
  const text = `${window?.app ?? ''} ${window?.title ?? ''}`.toLowerCase();
  return blocked.some(name => text.includes(name.toLowerCase().replace(/\.exe$/, '')));
}
