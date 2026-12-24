import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

let stored, windows, badges, colors;
const event = () => ({ addListener(fn) { this.fire = fn; } });
globalThis.chrome = {
  action: {
    onClicked: event(),
    setBadgeText: ({ tabId, text }) => badges.set(tabId, text),
    setBadgeBackgroundColor: ({ tabId, color }) => colors.set(tabId, color)
  },
  contextMenus: { onClicked: event(), removeAll() {}, create() {} },
  runtime: { onInstalled: event(), onStartup: event() },
  storage: { local: {
    get: key => key === null ? { ...stored } : { [key]: stored[key] },
    set: values => Object.assign(stored, values),
    remove: keys => [keys].flat().forEach(key => delete stored[key])
  } },
  windows: {
    onRemoved: event(),
    get: id => ({ ...windows[id] }),
    getAll: () => Object.values(windows),
    update: (id, changes) => Object.assign(windows[id], changes)
  }
};

const sw = await import('../service_worker.js');
const tab = { id: 101, windowId: 1 };
const otherTab = { id: 102, windowId: 1 };
const bounds = { left: 50, top: 60, width: 1100, height: 720, state: 'normal' };
const click = target => chrome.action.onClicked.fire(target);
const menu = (menuItemId, target = tab) => chrome.contextMenus.onClicked.fire({ menuItemId }, target);
const size = id => [windows[id].width, windows[id].height];

beforeEach(() => {
  stored = {};
  badges = new Map();
  colors = new Map();
  windows = { 1: { id: 1, ...bounds }, 2: { id: 2, ...bounds, width: 900 } };
});

test('capture only window bounds and state', () => {
  assert.deepEqual(sw.captureBounds(windows[1]), bounds);
});

test('save original bounds and show a mobile badge on the selected tab', async () => {
  await sw.applyPreset(1, 'mobile', 101);
  assert.deepEqual(stored['restoreBounds:1'].bounds, bounds);
  assert.equal(badges.get(101), 'M');
});

test('restore previous position, size and maximized state', async () => {
  const previous = { ...bounds, left: 70, top: 85, width: 940, height: 650, state: 'maximized' };
  await sw.restoreWindow(1, previous);
  assert.deepEqual(sw.captureBounds(windows[1]), previous);
});

test('restore an existing record and clear the badge', async () => {
  stored['restoreBounds:1'] = { bounds: { ...bounds, left: 10 } };
  await sw.toggleWindow(1, 101);
  assert.equal(windows[1].left, 10);
  assert.equal(badges.get(101), '');
  assert.equal(stored['restoreBounds:1'], undefined);
});

test('clear the previous tab badge when restoring from another tab', async () => {
  await click(tab);
  await click(otherTab);
  assert.equal(badges.get(101), '');
  assert.equal(badges.get(102), '');
});

test('move the badge without replacing original bounds or timestamp', async () => {
  await menu('preset-mobile');
  const first = stored['restoreBounds:1'];
  await menu('preset-tablet', otherTab);
  assert.equal(badges.get(101), '');
  assert.equal(badges.get(102), 'T');
  assert.deepEqual(stored['restoreBounds:1'], { ...first, badgeTabId: 102, presetId: 'tablet' });
});

test('omit the badge tab ID when unavailable', async () => {
  await sw.applyPreset(1, 'mobile');
  assert.ok(!('badgeTabId' in stored['restoreBounds:1']));
});

test('remove only stale window records on startup', async () => {
  stored = { 'restoreBounds:1': { bounds }, 'restoreBounds:3': { bounds }, selectedPreset: 'tablet' };
  await sw.cleanupStaleRestoreBounds();
  assert.deepEqual(stored, { 'restoreBounds:1': { bounds }, selectedPreset: 'tablet' });
});

test('scope badge text and color to the same tab', async () => {
  await sw.setBadge('mobile', 101);
  assert.equal(badges.get(101), 'M');
  assert.equal(colors.get(101), '#2563eb');
});

test('mobile menu resizes and sets a tab badge', async () => {
  await menu('preset-mobile');
  assert.deepEqual(size(1), [390, 844]);
  assert.equal(badges.get(101), 'M');
});

test('toolbar click toggles the active window', async () => {
  await click(tab);
  assert.deepEqual(size(1), [390, 844]);
  assert.equal(badges.get(101), 'M');
});

test('fall back to mobile for an unknown preset', async () => {
  await sw.applyPreset(1, 'unknown', 101);
  assert.equal(stored['restoreBounds:1'].presetId, 'mobile');
  assert.equal(badges.get(101), 'M');
});

test('handle missing restore bounds', async () => {
  await assert.doesNotReject(sw.restoreWindow(1, null));
});

test('tablet menu resizes and sets a tab badge', async () => {
  await menu('preset-tablet');
  assert.deepEqual(size(1), [768, 1024]);
  assert.equal(badges.get(101), 'T');
});

test('restore menu clears the original badge and record', async () => {
  await menu('preset-tablet');
  await menu('restore', otherTab);
  assert.deepEqual(sw.captureBounds(windows[1]), bounds);
  assert.equal(badges.get(101), '');
  assert.equal(badges.get(102), '');
  assert.equal(stored['restoreBounds:1'], undefined);
});

test('closing a window deletes its restore record', async () => {
  await click(tab);
  await chrome.windows.onRemoved.fire(1);
  assert.equal(stored['restoreBounds:1'], undefined);
});

test('toggle, restore, change preset and reuse the selection', async () => {
  await click(tab);
  assert.deepEqual(size(1), [390, 844]);
  await click(tab);
  assert.deepEqual(sw.captureBounds(windows[1]), bounds);
  await menu('preset-tablet');
  assert.deepEqual(size(1), [768, 1024]);
  await click(tab);
  await click(tab);
  assert.deepEqual(size(1), [768, 1024]);
});

test('keep two windows independent', async () => {
  await click(tab);
  await click({ id: 202, windowId: 2 });
  assert.equal(stored['restoreBounds:1'].bounds.width, 1100);
  assert.equal(stored['restoreBounds:2'].bounds.width, 900);
  await click(tab);
  assert.deepEqual(size(1), [1100, 720]);
  assert.deepEqual(size(2), [390, 844]);
});
