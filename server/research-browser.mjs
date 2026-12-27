/**
 * The research browser: each chat's own tabs (live pages drawn over the panel), the tab the agent works in,
 * and handing control between you and the agent. Electron is passed in, so tests run it with fakes.
 */
import { randomUUID } from 'node:crypto';
import { createBrowserTabRegistry, fitAgentViewport } from './browser-tabs.mjs';

export function createResearchBrowser({ window, createView, openExternal, browserPort, brokerUrl, scripts }) {
  const registry = createBrowserTabRegistry();
  const tabs = new Map();
  const owners = new Map();
  const tokens = new Map();
  let working = false;
  let agentTabId = '';
  let handoff = false;
  const handoffWaiters = new Set();
  const releaseHandoff = () => {
    if (!handoff && handoffWaiters.size === 0) return;
    handoff = false;
    for (const resolve of handoffWaiters) resolve();
    handoffWaiters.clear();
    publishBrowser();
  };
  const sharedPartition = 'commandwork-research-shared';
  let bounds = { x: 0, y: 0, width: 0, height: 0 };
  const ownerKey = (cwd, id) => JSON.stringify([cwd, id]);
  const visible = () => tabs.get(registry.onScreenTabId());
  const browserState = () => {
    const tab = visible();
    const page = tab?.view.webContents;
    const activeOwner = registry.visibleSessionId();
    const ownerTabs = registry.tabsFor(activeOwner);
    const listedTabs = ownerTabs.length ? ownerTabs : registry.tabsFor(null);
    const threadTabs = listedTabs.map(({ tabId }) => {
      const item = tabs.get(tabId);
      const contents = item?.view.webContents;
      const live = contents && !contents.isDestroyed();
      return { id: tabId, title: live ? contents.getTitle() || 'New tab' : 'Disconnected', url: live ? contents.getURL() : '' };
    });
    return {
      targetId: tab?.id ?? '', url: page && !page.isDestroyed() ? page.getURL() : '',
      loading: page && !page.isDestroyed() ? page.isLoading() : false, error: tab?.error ?? '',
      canGoBack: page && !page.isDestroyed() ? page.navigationHistory.canGoBack() : false,
      canGoForward: page && !page.isDestroyed() ? page.navigationHistory.canGoForward() : false,
      tabs: threadTabs, agentTabId: working ? agentTabId : '', handoff,
    };
  };
  const publishBrowser = () => {
    if (window && !window.isDestroyed()) window.webContents.send('commandwork:browser-state', browserState());
  };
  function layout() {
    const active = visible();
    for (const tab of tabs.values()) {
      const shown = tab === active && bounds.width > 0 && bounds.height > 0;
      tab.view.setVisible(shown);
      if (!shown) continue;
      if (tab.viewport && tab.provisional) {
        tab.provisional = false;
        tab.viewport = { width: bounds.width, height: bounds.height };
        tab.scale = 1;
        void tab.view.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
          ...tab.viewport, deviceScaleFactor: 0, mobile: false, scale: 1,
        }).catch(() => {});
      }
      const fit = tab.viewport ? fitAgentViewport(tab.viewport, bounds) : null;
      tab.view.setBounds(fit?.bounds ?? bounds);
      if (fit && tab.scale !== fit.scale) {
        tab.scale = fit.scale;
        void tab.view.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
          ...tab.viewport, deviceScaleFactor: 0, mobile: false, scale: fit.scale,
        }).catch(() => {});
      }
    }
    publishBrowser();
  }
  async function pinViewport(tab, lock) {
    const page = tab?.view.webContents;
    if (!page || page.isDestroyed() || Boolean(tab.viewport) === lock) return;
    try {
      const viewport = lock ? { width: bounds.width || 1024, height: bounds.height || 768 } : null;
      if (lock) {
        page.debugger.attach('1.3');
        const fit = fitAgentViewport(viewport, { ...bounds, width: bounds.width || viewport.width, height: bounds.height || viewport.height });
        tab.scale = fit.scale;
        await page.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 0, mobile: false, scale: fit.scale });
        tab.viewport = viewport;
        // Locked while off screen: no real panel size yet, so re-fit once it shows (see layout).
        tab.provisional = !bounds.width || !bounds.height;
      } else {
        await page.debugger.sendCommand('Emulation.clearDeviceMetricsOverride');
        tab.viewport = null;
        page.debugger.detach();
      }
    } catch {
      if (page.debugger.isAttached()) page.debugger.detach();
      tab.viewport = null;
    }
    layout();
  }
  function showSession(state) {
    const owner = state?.sessionId ? ownerKey(state.cwd, state.sessionId) : null;
    registry.setVisibleSession(owner);
    working = Boolean(state?.running);
    if (!working) {
      const previous = tabs.get(agentTabId);
      agentTabId = '';
      void pinViewport(previous, false);
      releaseHandoff();
    }
    layout();
  }
  async function createResearchTab(partition) {
    const tab = { view: createView({ webPreferences: {
      partition, sandbox: true, contextIsolation: true, nodeIntegration: false,
    }}), error: '' };
    const page = tab.view.webContents;
    tab.view.setVisible(false);
    window.contentView.addChildView(tab.view);
    try {
      page.debugger.attach('1.3');
      try {
        const { targetInfo } = await page.debugger.sendCommand('Target.getTargetInfo');
        tab.id = targetInfo.targetId;
      } finally {
        page.debugger.detach();
      }
      page.setWindowOpenHandler(() => ({ action: 'deny' }));
      // Zoom by gesture, like any browser: pinch, Ctrl + wheel, and Ctrl + 0 to reset.
      void page.setVisualZoomLevelLimits(1, 3).catch(() => {});
      const zoomTo = factor => page.setZoomFactor(Math.min(3, Math.max(0.5, Math.round(factor * 10) / 10)));
      page.on('zoom-changed', (_event, direction) => zoomTo(page.getZoomFactor() + (direction === 'in' ? 0.1 : -0.1)));
      page.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown' || !(input.control || input.meta)) return;
        if (input.key === '0') zoomTo(1);
        else if (input.key === '=' || input.key === '+') zoomTo(page.getZoomFactor() + 0.1);
        else if (input.key === '-') zoomTo(page.getZoomFactor() - 0.1);
        else return;
        event.preventDefault();
      });
      const restrict = (event, url) => { if (!/^https?:\/\//i.test(url)) event.preventDefault(); };
      page.on('will-navigate', restrict);
      page.on('will-redirect', restrict);
      page.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
      page.session.setPermissionCheckHandler(() => false);
      page.on('did-start-loading', () => { tab.error = ''; });
      for (const event of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'page-title-updated']) page.on(event, publishBrowser);
      page.on('did-fail-load', (_event, code, description, _url, main) => {
        if (main && code !== -3) { tab.error = description; publishBrowser(); }
      });
      await page.loadURL('about:blank');
      return tab;
    } catch (error) {
      if (window && !window.isDestroyed()) window.contentView.removeChildView(tab.view);
      if (!page.isDestroyed()) page.close();
      throw error;
    }
  }
  async function addTab(owner) {
    const binding = owner ? owners.get(owner) : null;
    const effectiveOwner = binding ? owner : null;
    if (registry.tabsFor(effectiveOwner).length >= 12) throw new Error('Close a tab before opening another.');
    const tab = await createResearchTab(binding ? binding.partition : sharedPartition);
    tabs.set(tab.id, tab);
    registry.add({ tabId: tab.id, ownerSessionId: effectiveOwner });
    registry.select(tab.id);
    layout();
    return tab.id;
  }
  async function markAgentTab(owner, id) {
    if (handoff) {
      await new Promise(resolve => handoffWaiters.add(resolve));
    }
    if (!working || registry.visibleSessionId() !== owner || registry.ownerOf(id) !== owner) return;
    if (agentTabId === id) return;
    const previous = tabs.get(agentTabId);
    agentTabId = id;
    await pinViewport(previous, false);
    await pinViewport(tabs.get(id), true);
    layout();
  }
  function closeTab(owner, id) {
    const tabOwner = registry.ownerOf(id);
    if (tabOwner !== owner && tabOwner !== null) throw new Error('This tab belongs to another chat.');
    if (working && agentTabId === id) throw new Error('This tab is in use by the agent.');
    if (registry.tabsFor(tabOwner).length <= 1) {
      // The chat's agent needs one page to work in, so its last tab is blanked rather than destroyed.
      void tabs.get(id).view.webContents.loadURL('about:blank').then(() => tabs.get(id)?.view.webContents.navigationHistory.clear(), () => {});
      return;
    }
    const { view } = tabs.get(id);
    tabs.delete(id);
    registry.remove(id);
    window.contentView.removeChildView(view);
    view.webContents.close();
    layout();
  }
  async function bindBrowser(cwd, sessionId) {
    const existing = sessionId && owners.get(ownerKey(cwd, sessionId));
    const binding = existing || { partition: 'commandwork-research-' + randomUUID(), token: randomUUID() };
    const tab = existing ? null : await createResearchTab(binding.partition);
    const { browser: script, desktop: desktopScript, files: filesScript } = scripts;
    return {
      servers: [{ name: 'commandwork_browser', command: 'node',
        args: [process.platform === 'win32' ? '"' + script + '"' : script, 'http://127.0.0.1:' + browserPort, brokerUrl(), binding.token], env: [] },
        ...(filesScript ? [{ name: 'commandwork_files', command: 'node',
          args: [process.platform === 'win32' ? '"' + filesScript + '"' : filesScript, brokerUrl(), binding.token], env: [] }] : []),
        ...(process.platform === 'win32' ? [{ name: 'commandwork_desktop', command: 'node',
          args: ['"' + desktopScript + '"', brokerUrl(), binding.token], env: [] }] : [])],
      commit(id) {
        if (existing) return;
        const owner = ownerKey(cwd, id);
        binding.owner = owner;
        owners.set(owner, binding);
        tokens.set(binding.token, binding);
        tabs.set(tab.id, tab);
        registry.add({ tabId: tab.id, ownerSessionId: owner });
      },
      discard() {
        if (!tab) return;
        if (window && !window.isDestroyed()) window.contentView.removeChildView(tab.view);
        if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
      },
    };
  }

  /** What the panel asks for: tab and page actions, the panel's bounds, and taking over from the agent. */
  async function handle(body) {
    if (body.action === 'state') return browserState();
    if (body.action === 'snapshot') {
      // A still image of the page, shown while app menus cover it (the live page would sit on top of them).
      const page = visible()?.view.webContents;
      if (!page || page.isDestroyed() || !bounds.width) return '';
      return (await page.capturePage()).toDataURL();
    }
    // Opening a link outside needs no page, so it works with no chat on screen.
    if (body.action === 'openExternal') {
      if (typeof body.url === 'string' && /^https?:\/\//i.test(body.url)) await openExternal(body.url);
      return;
    }
    const owner = registry.visibleSessionId();
    if (body.action === 'newTab') return addTab(owner);
    if (body.action === 'closeTab') return closeTab(owner, body.id);
    if (body.action === 'selectTab') {
      const tabOwner = registry.ownerOf(body.id);
      if ((tabOwner !== owner && tabOwner !== null) || !tabs.has(body.id)) return;
      registry.select(body.id);
      layout();
      return;
    }
    let tab = visible();
    if (body.action === 'bounds') {
      const next = body.bounds;
      if (!next || !['x', 'y', 'width', 'height'].every(key => Number.isSafeInteger(next[key]))) return;
      bounds = next;
      layout();
      return;
    }
    if (body.action === 'navigate' && (!tab || tab.view.webContents.isDestroyed())) {
      await addTab(owner);
      tab = visible();
    }
    const page = tab?.view.webContents;
    if (!page || page.isDestroyed()) throw new Error('Open a thread to use its browser.');
    if (body.action === 'navigate') {
      const url = new URL(body.url);
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Enter a website URL');
      void page.loadURL(url.href).catch(() => {});
    }
    if (body.action === 'forward' && page.navigationHistory.canGoForward()) page.navigationHistory.goForward();
    if (body.action === 'back' && page.navigationHistory.canGoBack()) page.navigationHistory.goBack();
    if (body.action === 'reload') page.reload();
    if (body.action === 'stop') page.stop();
    if (body.action === 'takeOver') {
      handoff = true;
      await pinViewport(tabs.get(agentTabId), false);
      publishBrowser();
      return;
    }
    if (body.action === 'resumeAgent') {
      releaseHandoff();
      return;
    }
    if (body.action === 'openExternal' && typeof body.url === 'string' && /^https?:\/\//i.test(body.url)) {
      await openExternal(body.url);
      return;
    }
  }

  return {
    handle, bindBrowser, showSession, addTab, closeTab, markAgentTab, publishBrowser,
    tabsFor: owner => registry.tabsFor(owner).map(tab => tab.tabId),
    ownerOf: id => registry.ownerOf(id),
    visibleSessionId: () => registry.visibleSessionId(),
    /** The chat a broker token belongs to. */
    bindingFor: token => tokens.get(token),
    close() { for (const { view } of tabs.values()) if (!view.webContents.isDestroyed()) view.webContents.close(); },
  };
}
