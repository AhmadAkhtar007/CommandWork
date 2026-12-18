// Browser actions are supplied by Microsoft's Playwright MCP, not reimplemented here.
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createConnection } from '@playwright/mcp';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve('playwright', { paths: [require.resolve('@playwright/mcp')] }));
const [endpoint, broker, token] = process.argv.slice(2);
let browser;
let context;
let owned = [];
const pageIds = new WeakMap();
const wrapped = new WeakMap();
const listeners = new Set();
const announced = new WeakSet();
let refreshing;
function refreshTabs() {
  if (refreshing) return refreshing;
  refreshing = host('/tabs').then(findOwned).finally(() => { refreshing = undefined; });
  return refreshing;
}
const poll = setInterval(() => {
  if (browser?.isConnected() && listeners.size) void refreshTabs().catch(() => {});
}, 500);
poll.unref();

async function host(action) {
  const timeoutMs = action.startsWith('/use/') ? 600000 : 10000;
  const response = await fetch(broker + action, {
    method: 'POST', headers: { Authorization: token }, signal: AbortSignal.timeout(timeoutMs),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(typeof value === 'string' ? value : 'Browser bridge unavailable.');
  return value;
}

function agentPage(page) {
  if (wrapped.has(page)) return wrapped.get(page);
  const proxy = new Proxy(page, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      if (key === 'close') return () => host('/close/' + pageIds.get(target));
      if (['bringToFront', 'goto', 'evaluate', 'screenshot', 'ariaSnapshot'].includes(key)) {
        return async (...args) => {
          await host('/use/' + pageIds.get(target));
          return value.apply(target, args);
        };
      }
      return value.bind(target);
    },
  });
  wrapped.set(page, proxy);
  return proxy;
}

async function findOwned(ids) {
  const ordered = new Map();
  for (const browserContext of browser.contexts()) {
    for (const page of browserContext.pages()) {
      let id = pageIds.get(page);
      if (!id && !page.isClosed()) {
        try {
          const session = await browserContext.newCDPSession(page);
          try { id = (await session.send('Target.getTargetInfo')).targetInfo.targetId; }
          finally { await session.detach(); }
          pageIds.set(page, id);
        } catch { continue; }
      }
      if (ids.includes(id) && !page.isClosed()) ordered.set(id, page);
    }
  }
  owned = ids.map(id => ordered.get(id)).filter(Boolean);
  if (!listeners.size) return;
  for (const page of owned) {
    if (announced.has(page)) continue;
    announced.add(page);
    for (const listener of listeners) listener(agentPage(page));
  }
}

async function researchContext() {
  if (!browser?.isConnected()) {
    browser = await chromium.connectOverCDP(endpoint);
    browser.once('disconnected', () => process.exit(0));
    context = undefined;
  }
  await refreshTabs();
  if (!owned.length) throw new Error('No browser tabs are available for this thread.');
  if (!context) context = new Proxy(owned[0].context(), {
    get(target, key) {
      if (key === 'pages') return () => owned.filter(page => !page.isClosed()).map(page => {
        announced.add(page);
        return agentPage(page);
      });
      if (key === 'on' || key === 'addListener' || key === 'off' || key === 'removeListener') {
        return (event, listener) => {
          if (event === 'page') {
            if (key === 'on' || key === 'addListener') listeners.add(listener);
            else listeners.delete(listener);
          } else target[key](event, listener);
          return context;
        };
      }
      if (key === 'newPage') return async () => {
        const id = await host('/new');
        for (let attempt = 0; attempt < 20; attempt++) {
          await refreshTabs();
          const page = owned.find(page => pageIds.get(page) === id);
          if (page) {
            await host('/use/' + id);
            return agentPage(page);
          }
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw new Error('The new browser tab did not connect.');
      };
      if (key === 'close') return async () => {};
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return context;
}
const server = await createConnection({ capabilities: ['core'], ignoreRoots: true, sharedBrowserContext: true, outputDir:path.join(os.tmpdir(),'CommandWork-browser',String(process.pid)) }, researchContext);
await server.connect(new StdioServerTransport());

process.stdin.once('end',()=>process.exit(0));
