export const PRESETS = {
  mobile: { width: 390, height: 844, badgeText: "M", title: "Mobile (390×844)" },
  tablet: { width: 768, height: 1024, badgeText: "T", title: "Tablet (768×1024)" }
};

export const DEFAULT_PRESET_ID = "mobile";
export const SELECTED_PRESET_KEY = "selectedPreset";
export const RESTORE_KEY_PREFIX = "restoreBounds:";

export const storage = {
  async get(key) {
    return await chrome.storage.local.get(key);
  },
  async set(obj) {
    await chrome.storage.local.set(obj);
  },
  async remove(key) {
    await chrome.storage.local.remove(key);
  }
};

export function restoreKey(windowId) {
  return `${RESTORE_KEY_PREFIX}${windowId}`;
}

function tabIdOrUndefined(tabId) {
  return typeof tabId === "number" ? tabId : undefined;
}

async function clearStoredBadgeTab(restore, currentTabId) {
  const storedBadgeTabId = tabIdOrUndefined(restore?.badgeTabId);
  const activeTabId = tabIdOrUndefined(currentTabId);
  if (storedBadgeTabId !== undefined && storedBadgeTabId !== activeTabId) {
    await setBadge(null, storedBadgeTabId);
  }
}

export async function setBadge(presetId, tabId) {
  try {
    const badgeText = presetId ? PRESETS[presetId]?.badgeText : "";
    const details = { text: badgeText ?? "" };
    if (typeof tabId === "number") details.tabId = tabId;

    await chrome.action.setBadgeText(details);
    const bgDetails = { color: badgeText ? "#2563eb" : "#000000" };
    if (typeof tabId === "number") bgDetails.tabId = tabId;
    await chrome.action.setBadgeBackgroundColor(bgDetails);
  } catch {
    // Ignore badge failures (e.g., older Chrome versions).
  }
}

export async function getSelectedPresetId() {
  const selected = await storage.get(SELECTED_PRESET_KEY);
  const presetId = selected?.[SELECTED_PRESET_KEY];
  return PRESETS[presetId] ? presetId : DEFAULT_PRESET_ID;
}

export async function setSelectedPresetId(presetId) {
  if (!PRESETS[presetId]) return;
  await storage.set({ [SELECTED_PRESET_KEY]: presetId });
}

export async function ensureNormalState(windowId) {
  const win = await chrome.windows.get(windowId);
  if (win.state !== "normal") {
    await chrome.windows.update(windowId, { state: "normal" });
  }
}

export function captureBounds(win) {
  return {
    left: typeof win.left === "number" ? win.left : 0,
    top: typeof win.top === "number" ? win.top : 0,
    width: typeof win.width === "number" ? win.width : undefined,
    height: typeof win.height === "number" ? win.height : undefined,
    state: win.state
  };
}

export async function applyPreset(windowId, presetId, tabId) {
  const actualPresetId = PRESETS[presetId] ? presetId : DEFAULT_PRESET_ID;
  const preset = PRESETS[actualPresetId];
  if (!preset) return;

  const win = await chrome.windows.get(windowId);
  const key = restoreKey(windowId);

  const existing = await storage.get(key);
  const restore = existing?.[key];

  const bounds = restore?.bounds ?? captureBounds(win);
  const badgeTabId = tabIdOrUndefined(tabId) ?? tabIdOrUndefined(restore?.badgeTabId);
  await clearStoredBadgeTab(restore, tabId);
  const restoreState = {
    bounds,
    presetId: actualPresetId,
    storedAt: restore?.storedAt ?? Date.now()
  };
  if (badgeTabId !== undefined) {
    restoreState.badgeTabId = badgeTabId;
  }
  await storage.set({
    [key]: restoreState
  });

  await ensureNormalState(windowId);
  await chrome.windows.update(windowId, {
    left: bounds.left,
    top: bounds.top,
    width: preset.width,
    height: preset.height,
    focused: true
  });

  await setBadge(actualPresetId, tabId);
}

export async function restoreWindow(windowId, bounds) {
  await ensureNormalState(windowId);

  const { left, top, width, height, state } = bounds ?? {};

  await chrome.windows.update(windowId, {
    left: typeof left === "number" ? left : undefined,
    top: typeof top === "number" ? top : undefined,
    width: typeof width === "number" ? width : undefined,
    height: typeof height === "number" ? height : undefined,
    focused: true,
    state: "normal"
  });

  if (state && state !== "normal") {
    try {
      await chrome.windows.update(windowId, { state });
    } catch {
      // Some states may be disallowed depending on platform/window type.
    }
  }
}

export async function toggleWindow(windowId, tabId) {
  const key = restoreKey(windowId);
  const existing = await storage.get(key);
  const restore = existing?.[key];

  if (restore?.bounds) {
    await restoreWindow(windowId, restore.bounds);
    await storage.remove(key);
    await clearStoredBadgeTab(restore, tabId);
    await setBadge(null, tabId);
    return;
  }

  const presetId = await getSelectedPresetId();
  await applyPreset(windowId, presetId, tabId);
}

export const MENU_ID_MOBILE = "preset-mobile";
export const MENU_ID_TABLET = "preset-tablet";
export const MENU_ID_RESTORE = "restore";

export async function setupContextMenus() {
  await chrome.contextMenus.removeAll();

  chrome.contextMenus.create({
    id: MENU_ID_MOBILE,
    title: PRESETS.mobile.title,
    contexts: ["action"]
  });
  chrome.contextMenus.create({
    id: MENU_ID_TABLET,
    title: PRESETS.tablet.title,
    contexts: ["action"]
  });
  chrome.contextMenus.create({
    id: "sep-1",
    type: "separator",
    contexts: ["action"]
  });
  chrome.contextMenus.create({
    id: MENU_ID_RESTORE,
    title: "Restore previous size",
    contexts: ["action"]
  });
}

export async function cleanupStaleRestoreBounds() {
  const stored = await storage.get(null);
  const windows = await chrome.windows.getAll();
  const openWindowIds = new Set(
    windows
      .map((win) => win.id)
      .filter((id) => typeof id === "number")
  );

  const staleKeys = Object.keys(stored ?? {}).filter((key) => {
    if (!key.startsWith(RESTORE_KEY_PREFIX)) return false;
    const windowId = Number(key.slice(RESTORE_KEY_PREFIX.length));
    return !openWindowIds.has(windowId);
  });

  if (staleKeys.length > 0) {
    await storage.remove(staleKeys);
  }
}

export async function initializeExtension() {
  await setupContextMenus();
  await cleanupStaleRestoreBounds();
}


chrome.action.onClicked.addListener(async (tab) => {
  const windowId = tab?.windowId;
  if (typeof windowId !== "number") return;

  try {
    await toggleWindow(windowId, tab.id);
  } catch (err) {
    console.error("Toggle failed:", err);
    try {
      await storage.remove(restoreKey(windowId));
      await setBadge(null, tab.id);
    } catch {
      // Ignore cleanup failures.
    }
  }
});

chrome.runtime.onInstalled.addListener(() => {
  initializeExtension().catch((err) => console.error("Extension init failed:", err));
});

chrome.runtime.onStartup?.addListener(() => {
  initializeExtension().catch((err) => console.error("Extension init failed:", err));
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const windowId = tab?.windowId;
  const tabId = tab?.id;
  if (typeof windowId !== "number") return;

  try {
    if (info.menuItemId === MENU_ID_MOBILE) {
      await setSelectedPresetId("mobile");
      await applyPreset(windowId, "mobile", tabId);
      return;
    }

    if (info.menuItemId === MENU_ID_TABLET) {
      await setSelectedPresetId("tablet");
      await applyPreset(windowId, "tablet", tabId);
      return;
    }

    if (info.menuItemId === MENU_ID_RESTORE) {
      const key = restoreKey(windowId);
      const existing = await storage.get(key);
      const restore = existing?.[key];
      if (!restore?.bounds) return;

      await restoreWindow(windowId, restore.bounds);
      await storage.remove(key);
      await clearStoredBadgeTab(restore, tabId);
      await setBadge(null, tabId);
    }
  } catch (err) {
    console.error("Context menu action failed:", err);
  }
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  try {
    await storage.remove(restoreKey(windowId));
  } catch {
    // Ignore.
  }
});
