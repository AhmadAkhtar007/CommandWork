import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { accountApi, catalogModels, mcpServers, readCommandCodeJson, runCommandCode } from './command-code.mjs';
import { atomic, dataRoot } from './work-projects.mjs';

const validName = /^[a-z][a-z0-9_-]{0,47}$/i;

/**
 * Google's Workspace connectors, one per product. Google offers no automatic sign-up for apps, so each user
 * makes their own sign-in key once (Google's quick setup) and every product then connects with it.
 * `/mcp/v1self` is Google's path for apps that cannot show Google's own approval forms, which Command Code cannot.
 */
const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/';
const DRIVE_FILES = ['drive.readonly', 'drive.file'];
export const GOOGLE_PRODUCTS = {
  gmail: { host: 'gmailmcp', scopes: ['gmail.readonly', 'gmail.compose', 'gmail.modify'] },
  google_drive: { host: 'drivemcp', scopes: DRIVE_FILES },
  google_docs: { host: 'docsmcp', scopes: [...DRIVE_FILES, 'documents.readonly', 'documents'] },
  google_sheets: { host: 'sheetsmcp', scopes: [...DRIVE_FILES, 'spreadsheets.readonly', 'spreadsheets'] },
  google_slides: { host: 'slidesmcp', scopes: [...DRIVE_FILES, 'presentations.readonly', 'presentations'] },
  google_calendar: { host: 'calendarmcp', scopes: ['calendar.calendarlist.readonly', 'calendar.events.freebusy', 'calendar.events.readonly', 'calendar.events'] },
  google_chat: { host: 'chatmcp', scopes: ['chat.spaces.readonly', 'chat.memberships.readonly', 'chat.messages.readonly'] },
  google_tasks: { host: 'tasksmcp', scopes: ['tasks.readonly', 'tasks'] },
};
const googleKeyFile = () => path.join(dataRoot, 'google-client.json');

async function googleKey() {
  try {
    const key = JSON.parse(await readFile(googleKeyFile(), 'utf8'));
    return typeof key?.clientId === 'string' && typeof key?.clientSecret === 'string' ? key : null;
  } catch { return null; }
}

/** The Google entry Command Code reads: Google's address plus the user's own sign-in key and this product's permissions. */
export function googleServer(product, key) {
  const spec = GOOGLE_PRODUCTS[product];
  return {
    transport: 'http',
    url: `https://${spec.host}.googleapis.com/mcp/v1self`,
    oauth: {
      authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      clientId: key.clientId,
      scopes: spec.scopes.map(scope => GOOGLE_SCOPE + scope),
    },
  };
}

/** Header lines like "Authorization: Bearer abc" become -H arguments; nothing else is accepted. */
export function headerArgs(raw) {
  if (raw === undefined || raw === '') return [];
  const lines = String(raw).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return lines.flatMap(line => {
    const match = /^([A-Za-z0-9-]{1,64}):\s*(\S.{0,2000})$/.exec(line);
    if (!match) throw new Error(`"${line.split(':')[0]}" is not a header. Use one per line, like Authorization: Bearer your-key.`);
    return ['--header', `${match[1]}: ${match[2]}`];
  });
}

async function readLocalCatalogOptions(configuredModel, configuredEffort) {
  try {
    const models = (await catalogModels()).filter((m) => !m?.hidden);
    if (!models.length) return { configOptions: [], configuredModel };
    models.sort((a, b) => (a.display?.order ?? 9999) - (b.display?.order ?? 9999));

    const currentModel = configuredModel && models.some((m) => m.id === configuredModel)
      ? configuredModel
      : models[0].id;
    const modelEntry = models.find((m) => m.id === currentModel) ?? models[0];
    const configOptions = [
      {
        id: 'model',
        name: 'Model',
        category: 'model',
        type: 'select',
        currentValue: currentModel,
        options: models.map((m) => ({
          value: m.id,
          name: m.display?.label ?? m.name ?? m.id,
          description: m.display?.description ?? undefined,
        })),
      },
    ];
    if (Array.isArray(modelEntry?.reasoningEfforts) && modelEntry.reasoningEfforts.length) {
      const currentEffort = configuredEffort && modelEntry.reasoningEfforts.includes(configuredEffort)
        ? configuredEffort
        : modelEntry.reasoningEfforts[0];
      configOptions.push({
        id: 'thought_level',
        name: 'Effort',
        category: 'thought_level',
        type: 'select',
        currentValue: currentEffort,
        options: modelEntry.reasoningEfforts.map((level) => ({
          value: level,
          name: level.charAt(0).toUpperCase() + level.slice(1),
        })),
      });
    }
    return { configOptions, configuredModel: currentModel };
  } catch {
    return { configOptions: [], configuredModel };
  }
}

// Plan order used by the Command Code CLI to decide which models a plan unlocks.
const PLAN_ORDER = ['individual-go', 'individual-go-v1', 'individual-goat', 'individual-pro', 'individual-pro-v1', 'individual-provider', 'individual-max', 'individual-ultra', 'teams-pro'];
const PLAN_NAMES = { 'individual-go': 'Go', 'individual-go-v1': 'Go', 'individual-goat': 'GOAT', 'individual-pro': 'Pro', 'individual-pro-v1': 'Pro', 'individual-provider': 'Provider', 'individual-max': 'Max', 'individual-ultra': 'Ultra', 'teams-pro': 'Teams Pro' };
let planCache;

const PLAN_CREDITS = { 'individual-go': 10, 'individual-go-v1': 10, 'individual-goat': 70, 'individual-pro': 30, 'individual-pro-v1': 80, 'individual-provider': 15, 'individual-max': 150, 'individual-ultra': 300, 'teams-pro': 40 };

const normalPlan = (id) => (typeof id === 'string' ? id.toLowerCase().replace(/_/g, '-') : null);

async function fetchPlanId() {
  return normalPlan((await accountApi('/v1/billing/subscriptions'))?.data?.planId);
}

/** Plan, monthly credits and the rolling usage windows, for Settings. */
export async function accountUsage() {
  const [subscription, credits] = await Promise.all([accountApi('/v1/billing/subscriptions'), accountApi('/v1/billing/credits')]);
  if (!subscription && !credits) return null;
  const planId = normalPlan(subscription?.data?.planId);
  const balance = credits?.credits ?? {};
  const window = (name, value) => (value && typeof value.cap === 'number' && value.cap > 0
    ? { name, used: Number(value.used) || 0, cap: value.cap, resetsAt: value.resetAt ?? null } : null);
  return {
    plan: planId ? PLAN_NAMES[planId] ?? null : null,
    monthly: { left: (Number(balance.monthlyCredits) || 0) + (Number(balance.purchasedCredits) || 0) + (Number(balance.freeCredits) || 0), total: planId ? PLAN_CREDITS[planId] ?? null : null },
    renewsAt: subscription?.data?.cancelAtPeriodEnd ? null : subscription?.data?.currentPeriodEnd ?? null,
    endsAt: subscription?.data?.cancelAtPeriodEnd ? subscription?.data?.currentPeriodEnd ?? null : null,
    windows: [window('5-hour', credits?.windowLimits?.fiveHour), window('Weekly', credits?.windowLimits?.weekly)].filter(Boolean),
  };
}

/** Per-model group, efforts and plan lock. Unknown plan or model means unlocked. */
export async function modelAccess() {
  planCache ??= fetchPlanId().then((id) => (id ? id : (planCache = undefined, null)));
  const [planId, catalog] = await Promise.all([planCache, catalogModels()]);
  const rank = planId ? PLAN_ORDER.indexOf(planId) : -1;
  const models = {};
  for (const model of catalog) {
    if (typeof model?.id !== 'string') continue;
    const needed = typeof model.minimumPlan === 'string' ? PLAN_ORDER.indexOf(model.minimumPlan) : -1;
    models[model.id] = {
      group: typeof model.display?.group === 'string' ? model.display.group : undefined,
      efforts: Array.isArray(model.reasoningEfforts) ? model.reasoningEfforts : [],
      lockedPlan: rank >= 0 && needed > rank ? PLAN_NAMES[model.minimumPlan] : undefined,
      hidden: model.hidden === true || undefined,
    };
  }
  return { plan: planId ? PLAN_NAMES[planId] ?? null : null, models };
}

export async function commandCodeAccount() {
  const [config, auth] = await Promise.all([readCommandCodeJson('config.json'), readCommandCodeJson('auth.json')]);
  const effortMap = config?.reasoningEffort && typeof config.reasoningEffort === 'object' ? config.reasoningEffort : null;
  const fallbackModel = typeof config?.model === 'string' && config.model.trim()
    ? config.model.trim()
    : (effortMap ? Object.keys(effortMap)[0] : undefined);
  const fallbackEffort = fallbackModel && effortMap && typeof effortMap[fallbackModel] === 'string'
    ? effortMap[fallbackModel]
    : undefined;
  const { configOptions, configuredModel } = await readLocalCatalogOptions(fallbackModel, fallbackEffort);
  const localName = typeof auth?.user === 'string' ? auth.user.trim()
    : typeof auth?.email === 'string' ? auth.email.trim()
      : typeof auth?.username === 'string' ? auth.username.trim() : '';

  if (localName || configOptions.length || configuredModel) {
    return { name: localName, configuredModel, configOptions };
  }

  try {
    const status = JSON.parse(await runCommandCode(['status', '--json'], 3000));
    if (status.authenticated === true) {
      return {
        name: typeof status.user === 'string' ? status.user.trim() : '',
        configuredModel: typeof status.model === 'string' ? status.model.trim() || undefined : undefined,
        configOptions,
      };
    }
  } catch { /* The CLI may be missing, offline, or signed out. */ }
  return { name: '', configOptions };
}

async function configuredConnectors() {
  return Object.entries(await mcpServers()).filter(([name, entry]) => {
      if (!validName.test(name) || name.includes('__') || name.toLowerCase() === 'commandwork_browser') return false;
      if (typeof entry?.command === 'string' && entry.command.trim()) return true;
      return ['http', 'sse', undefined].includes(entry?.transport ?? entry?.type) &&
        typeof entry?.url === 'string' && entry.url.startsWith('https://');
    }).map(([name, entry]) => ({
      name,
      transport: typeof entry?.command === 'string' && entry.command.trim() ? 'stdio' : 'http',
    }));
}

let activeMutation = false;
async function connectorStatuses() {
  const items = await configuredConnectors();
  const remote = items.filter(item => item.transport === 'http');
  if (!remote.length) return items.map(item => ({ ...item, signIn: 'valid' }));
  try {
    const output = await runCommandCode(['mcp', 'auth', '--list']);
    const states = new Map([...output.matchAll(/^\s*([\w-]+): (valid|expired)\s*$/gm)]
      .map(([, name, status]) => [name.toLowerCase(), status]));
    const recognized = /Authenticated MCP Servers|No servers with stored authentication/.test(output);
    return items.map(item => item.transport === 'stdio'
      ? { ...item, signIn: 'valid' }
      : { ...item, signIn: states.get(item.name.toLowerCase()) ?? (recognized ? 'missing' : 'unknown') });
  } catch {
    return items.map(item => item.transport === 'stdio'
      ? { ...item, signIn: 'valid' }
      : { ...item, signIn: 'unknown' });
  }
}

export async function manageConnectors(action, payload = {}) {
  if (action === 'connectors:list') return connectorStatuses();
  if (action === 'connectors:googleKey') return { saved: Boolean(await googleKey()) };
  if (action === 'connectors:saveGoogleKey') {
    const clientId = String(payload.clientId ?? '').trim();
    const clientSecret = String(payload.clientSecret ?? '').trim();
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error('The client ID ends in .apps.googleusercontent.com. Copy it from the Google page.');
    if (!/^[\w-]{10,}$/.test(clientSecret)) throw new Error('Paste the client secret from the same Google page.');
    await atomic(googleKeyFile(), JSON.stringify({ clientId, clientSecret }));
    return { saved: true };
  }
  const { name } = payload;
  if (typeof name !== 'string' || !validName.test(name) || name.includes('__') || name.toLowerCase() === 'commandwork_browser') {
    throw new Error('Use a server name with letters, numbers, underscores, or hyphens.');
  }
  if (activeMutation) throw new Error('Finish the current connector setup first.');
  activeMutation = true;
  try {
    const existing = (await configuredConnectors()).find(item => item.name.toLowerCase() === name.toLowerCase());
    let args;
    if (action === 'connectors:add') {
      if (existing) throw new Error('That connector is already configured.');
      if (GOOGLE_PRODUCTS[name]) {
        const key = await googleKey();
        if (!key) throw new Error('Set up Google first: it takes one Google page and two pasted values.');
        // Command Code's own add-json saves the entry, keeps the secret out of the JSON, and opens Google sign-in.
        try { await runCommandCode(['mcp', 'add-json', '--scope', 'user', '--client-secret', key.clientSecret, name, JSON.stringify(googleServer(name, key))], 180000); }
        catch { throw new Error('Google sign-in did not finish. Choose Sign in on the connector to try again.'); }
        return connectorStatuses();
      }
      if (typeof payload.command === 'string' && payload.command.trim()) {
        // A program on this PC that speaks MCP, e.g. "npx -y some-mcp-server". The user typed it, so it runs as they asked.
        const parts = payload.command.trim().match(/"[^"]*"|\S+/g).map(part => part.replace(/^"|"$/g, ''));
        const env = String(payload.env ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).flatMap(line => {
          if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(line)) throw new Error(`"${line.split('=')[0]}" is not a setting. Use NAME=value, one per line.`);
          return ['--env', line];
        });
        args = ['add', '--transport', 'stdio', '--scope', 'user', ...env, name, '--', ...parts];
      } else {
      let url;
      try { url = new URL(payload.url); } catch { throw new Error('Enter a valid HTTPS MCP address.'); }
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
        throw new Error('Enter an HTTPS MCP address without credentials, query parameters, or a fragment.');
      }
      args = ['add', '--transport', 'http', '--scope', 'user', ...headerArgs(payload.headers), name, url.href];
      }
    } else if (action === 'connectors:auth' && existing) {
      args = ['auth', existing.name];
    } else if (action === 'connectors:remove' && existing) {
      args = ['remove', existing.name];
    } else {
      throw new Error('Choose a configured connector.');
    }
    try {
      await runCommandCode(['mcp', ...args], 180000);
    } catch {
      throw new Error('Command Code could not finish setup. Check its sign-in and try again.');
    }
    return connectorStatuses();
  } finally {
    activeMutation = false;
  }
}

function parseSkillsList(output) {
  const skills = [];
  let scope = 'global';
  for (const rawLine of output.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (/^Global\s*\(/i.test(trimmed)) { scope = 'global'; continue; }
    if (/^Bundled\s*\(/i.test(trimmed)) { scope = 'bundled'; continue; }
    const match = rawLine.match(/^\s{2,}([^\s·]+)\s+·\s+(.+)$/);
    if (match) {
      skills.push({ name: match[1].trim(), description: match[2].trim(), scope });
    }
  }
  return skills;
}

export async function manageSkills(action, payload = {}) {
  if (action === 'skills:list') {
    const output = await runCommandCode(['skills', 'list'], 15000);
    return parseSkillsList(output);
  }
  if (action === 'skills:add') {
    const repo = typeof payload.repo === 'string' ? payload.repo.trim() : '';
    if (!repo || (!/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(repo) && !/^https:\/\/github\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+/i.test(repo))) {
      throw new Error('Enter a GitHub repository (owner/repo or https://github.com/owner/repo).');
    }
    await runCommandCode(['skills', 'add', repo], 60000);
    return parseSkillsList(await runCommandCode(['skills', 'list'], 15000));
  }
  if (action === 'skills:remove') {
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (!name || !/^[a-z0-9][a-z0-9_.:-]{0,96}$/i.test(name)) {
      throw new Error('Choose a valid skill to remove.');
    }
    await runCommandCode(['skills', 'remove', name], 30000);
    return parseSkillsList(await runCommandCode(['skills', 'list'], 15000));
  }
  throw new Error('Unknown skills action.');
}
