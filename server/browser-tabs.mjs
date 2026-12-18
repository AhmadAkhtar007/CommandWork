// Which browser tab is on screen and which tabs each chat may see. The browser is one native surface
// shared by every chat, but each tab belongs to the chat that opened it.

/** Owner key used for tabs that no chat claimed (shared tabs). */
const SHARED_OWNER_KEY = "*";

/**
 * Where a fixed viewport sits inside the panel, like Chrome's device mode:
 * scaled down (never up) to fit, centered horizontally, at the top.
 */
export function fitAgentViewport(viewport, bounds) {
  const scale = Math.min(1, bounds.width / viewport.width, bounds.height / viewport.height);
  const width = Math.max(1, Math.round(viewport.width * scale));
  const height = Math.max(1, Math.round(viewport.height * scale));
  return { scale, bounds: { x: bounds.x + Math.floor((bounds.width - width) / 2), y: bounds.y, width, height } };
}

function ownerKey(ownerSessionId) {
  return ownerSessionId ?? SHARED_OWNER_KEY;
}

function normalizeOwner(ownerSessionId) {
  return typeof ownerSessionId === "string" && ownerSessionId.trim() ? ownerSessionId : null;
}

/**
 * Bookkeeping for every open tab: order, owner, the active tab per owner, and
 * the conversation currently on screen. Pure state; no Electron, no React.
 */
export function createBrowserTabRegistry() {
  /** @type {Map<string, { tabId: string, ownerSessionId: string | null }>} */
  const tabs = new Map();
  /** @type {string[]} */
  let order = [];
  /** @type {Map<string, string>} owner key -> active tab id */
  const activeByOwner = new Map();
  /** @type {string | null} */
  let visibleSessionId = null;
  /** The last tab explicitly selected while it could take the screen. */
  /** @type {string | null} */
  let onScreenSelection = null;

  function get(tabId) {
    return tabs.get(tabId) ?? null;
  }

  function has(tabId) {
    return tabs.has(tabId);
  }

  function list() {
    return order.map((tabId) => tabs.get(tabId)).filter(Boolean);
  }

  function tabsFor(ownerSessionId) {
    const owner = normalizeOwner(ownerSessionId);
    return list().filter((tab) => tab.ownerSessionId === owner);
  }

  function ownerOf(tabId) {
    return tabs.get(tabId)?.ownerSessionId ?? null;
  }

  function isOwnerOnScreen(ownerSessionId) {
    return ownerSessionId === null || ownerSessionId === visibleSessionId;
  }

  /**
   * Whether a tab may take the screen right now. Tabs owned by the visible
   * conversation (and shared tabs) surface; everything else stays background.
   */
  function surfacingFor(tabId) {
    const tab = tabs.get(tabId);
    if (!tab) return null;
    return isOwnerOnScreen(tab.ownerSessionId) ? "foreground" : "background";
  }

  function add({ tabId, ownerSessionId = null }) {
    if (tabs.has(tabId)) throw new Error(`Duplicate browser tab: ${tabId}`);
    const tab = { tabId, ownerSessionId: normalizeOwner(ownerSessionId) };
    tabs.set(tabId, tab);
    order.push(tabId);
    const key = ownerKey(tab.ownerSessionId);
    if (!activeByOwner.has(key)) activeByOwner.set(key, tabId);
    return tab;
  }

  /**
   * Make a tab the active one for its owner. A tab that may take the screen
   * also becomes the on-screen tab, so a shared tab picked from a
   * conversation's tab strip really shows up.
   */
  function select(tabId) {
    const tab = tabs.get(tabId);
    if (!tab) throw new Error(`Unknown browser tab: ${tabId}`);
    activeByOwner.set(ownerKey(tab.ownerSessionId), tabId);
    if (isOwnerOnScreen(tab.ownerSessionId)) onScreenSelection = tabId;
    return tab;
  }

  /**
   * Forget a tab. Returns which tab should become active for that owner (the
   * neighbour to the right, else the left, else none) and whether the owner
   * has any tabs left.
   */
  function remove(tabId) {
    const tab = tabs.get(tabId);
    if (!tab) return null;
    const key = ownerKey(tab.ownerSessionId);
    const siblings = order.filter((id) => tabs.get(id)?.ownerSessionId === tab.ownerSessionId);
    const index = siblings.indexOf(tabId);
    const wasActive = activeByOwner.get(key) === tabId;
    tabs.delete(tabId);
    order = order.filter((id) => id !== tabId);
    if (onScreenSelection === tabId) onScreenSelection = null;
    const remaining = siblings.filter((id) => id !== tabId);
    let nextActiveTabId = activeByOwner.get(key) ?? null;
    if (wasActive) {
      nextActiveTabId = remaining[Math.min(index, remaining.length - 1)] ?? remaining[index - 1] ?? null;
      if (nextActiveTabId) activeByOwner.set(key, nextActiveTabId);
      else activeByOwner.delete(key);
    }
    return { tab, wasActive, nextActiveTabId, ownerHasTabs: remaining.length > 0 };
  }

  /** Every tab of one owner becomes another's, and keeps being the active one. */
  function reassignOwner(fromOwnerSessionId, toOwnerSessionId) {
    const from = normalizeOwner(fromOwnerSessionId);
    const to = normalizeOwner(toOwnerSessionId);
    const moved = tabsFor(from);
    for (const tab of moved) tab.ownerSessionId = to;
    const active = activeByOwner.get(ownerKey(from));
    activeByOwner.delete(ownerKey(from));
    if (active) activeByOwner.set(ownerKey(to), active);
    return moved.map((tab) => tab.tabId);
  }

  function reorder(tabIds) {
    const nextOrder = Array.isArray(tabIds) ? tabIds.map(String) : [];
    if (nextOrder.length !== order.length) {
      throw new Error("Tab order must include every open tab.");
    }
    if (new Set(nextOrder).size !== nextOrder.length) {
      throw new Error("Tab order must not contain duplicate tabs.");
    }
    if (nextOrder.some((tabId) => !tabs.has(tabId))) {
      throw new Error("Tab order contains an unknown tab.");
    }
    order = nextOrder;
    return list();
  }

  function setVisibleSession(sessionId) {
    const next = normalizeOwner(sessionId);
    if (next !== visibleSessionId) onScreenSelection = null;
    visibleSessionId = next;
    return visibleSessionId;
  }

  function getVisibleSessionId() {
    return visibleSessionId;
  }

  function activeTabIdFor(ownerSessionId) {
    return activeByOwner.get(ownerKey(normalizeOwner(ownerSessionId))) ?? null;
  }

  /**
   * The tab that belongs on screen: the last tab picked while it could take
   * the screen, else the visible conversation's active tab, else the shared one.
   */
  function onScreenTabId() {
    if (onScreenSelection && tabs.has(onScreenSelection) && surfacingFor(onScreenSelection) === "foreground") {
      return onScreenSelection;
    }
    if (visibleSessionId !== null) {
      const owned = activeByOwner.get(visibleSessionId);
      if (owned) return owned;
    }
    return activeByOwner.get(SHARED_OWNER_KEY) ?? null;
  }

  function activeTabIdByOwner() {
    return Object.fromEntries(activeByOwner);
  }

  function clear() {
    tabs.clear();
    order = [];
    activeByOwner.clear();
    onScreenSelection = null;
  }

  return {
    add,
    select,
    remove,
    reassignOwner,
    reorder,
    get,
    has,
    list,
    tabsFor,
    ownerOf,
    surfacingFor,
    setVisibleSession,
    visibleSessionId: getVisibleSessionId,
    onScreenTabId,
    activeTabIdFor,
    activeTabIdByOwner,
    clear,
    size: () => tabs.size,
  };
}

