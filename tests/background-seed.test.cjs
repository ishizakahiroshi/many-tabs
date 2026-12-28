'use strict';

// service worker が起き直した直後の background.js が、レールの設定を覚え直すことを確かめる。
// background.js を合成の chrome で動かす（値はすべて合成）。

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

const never = () => new Promise(() => {});
const flush = () => new Promise(resolve => setTimeout(resolve, 120));

// tabs: chrome.tabs.query が返すタブ（合成）
// reply: background → タブの sendMessage への返事（既定は返事なし = Promise が解決しない）
// queryFails: chrome.tabs.query が失敗する
function loadBackground({ tabs, reply = never, queryFails = false } = {}) {
  const listeners = [];
  const events = {};
  const toTabs = [];
  const event = { addListener() {} };
  const allTabs = tabs || [{ id: 21, index: 0, windowId: 5, title: 'Synthetic', url: '', active: true, groupId: -1 }];
  const chrome = {
    i18n: { getMessage: key => key },
    sidePanel: { setPanelBehavior: () => Promise.resolve() },
    runtime: { onMessage: { addListener(fn) { listeners.push(fn); } } },
    tabs: {
      query: async (q = {}) => {
        if (queryFails) throw new Error('synthetic failure');
        return allTabs.filter(t => q.windowId === undefined || t.windowId === q.windowId);
      },
      sendMessage: (tabId, msg) => { toTabs.push({ tabId, msg }); return reply(tabId, msg); }
    },
    tabGroups: { query: async () => [] }
  };
  for (const name of ['Created', 'Removed', 'Updated', 'Moved', 'Attached', 'Detached', 'Activated', 'Replaced']) {
    chrome.tabs['on' + name] = { addListener(fn) { events[name] = fn; } };
    chrome.tabGroups['on' + name] = event;
  }
  const context = vm.createContext({ chrome, console, setTimeout, clearTimeout });
  context.importScripts = (...files) => {
    for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), context);
  };
  vm.runInContext(source, context);
  const ask = (msg, tabId = 21) => new Promise((resolve) => {
    let replied = false;
    const respond = (data) => { replied = true; resolve(data); };
    const sender = { tab: { id: tabId, windowId: 5 } };
    for (const fn of listeners) fn(msg, sender, respond);
    setImmediate(() => { if (!replied) resolve(undefined); });
  });
  return { ask, toTabs, listeners, events, api: chrome.tabs };
}

const prefs = {
  position: 'left', autoExpand: true, span: { a: 0.2, b: 0.8 }, free: null, lang: 'en', mode: 'slim'
};

test('a fresh service worker reports that it has not learned the session settings yet', async () => {
  const { ask } = loadBackground();
  const snap = await ask({ type: 'rail-init', visible: true });
  assert.equal(snap.seeded, false);
  assert.equal(snap.position, 'right');
});

test('the first rail-init with settings restores them after the service worker restarts', async () => {
  const { ask } = loadBackground();
  const snap = await ask({ type: 'rail-init', visible: true, prefs });
  assert.equal(snap.seeded, true);
  assert.equal(snap.position, 'left');
  assert.equal(snap.autoExpand, true);
  assert.deepEqual({ ...snap.span }, { a: 0.2, b: 0.8 });
  assert.equal(snap.free, null);
  assert.equal(snap.lang, 'en');
  assert.equal(snap.tabPref.mode, 'slim');
});

test('later rail-init settings do not overwrite the first ones, but restore that tab\'s mode', async () => {
  const { ask } = loadBackground();
  await ask({ type: 'rail-init', visible: true, prefs });
  const snap = await ask({ type: 'rail-init', visible: true,
    prefs: { position: 'bottom', autoExpand: false, span: null, free: null, lang: null, mode: 'hidden' } }, 22);
  assert.equal(snap.position, 'left');
  assert.equal(snap.lang, 'en');
  assert.equal(snap.tabPref.mode, 'hidden');
});

test('a full rail-pref from a rail that knew the settings counts as the session settings', async () => {
  const { ask } = loadBackground();
  await ask({ type: 'rail-pref', known: true, mode: 'translucent', position: 'top', autoExpand: false, span: null, free: null, lang: null });
  const snap = await ask({ type: 'rail-init', visible: true, prefs });
  assert.equal(snap.seeded, true);
  assert.equal(snap.position, 'top');
});

test('a change from a rail that did not know the settings does not mark them learned', async () => {
  const { ask } = loadBackground();
  await ask({ type: 'rail-pref', known: false, mode: 'slim', autoExpand: true });
  const before = await ask({ type: 'rail-init', visible: true }, 23);
  assert.equal(before.seeded, false);
  assert.equal(before.autoExpand, true);
  // 後から知っているレールの設定が届けば、変えられていない分はそれで覚え直す
  const snap = await ask({ type: 'rail-init', visible: true, prefs: { ...prefs, autoExpand: false } }, 22);
  assert.equal(snap.seeded, true);
  assert.equal(snap.position, 'left');
  assert.equal(snap.lang, 'en');
  assert.equal(snap.autoExpand, true);
});

test('a restarted service worker asks the open tabs for the settings and pushes them to the new tab', async () => {
  const tabs = [
    { id: 21, index: 0, windowId: 5, title: 'Synthetic new', url: '', active: true, groupId: -1 },
    { id: 22, index: 1, windowId: 5, title: 'Synthetic old', url: '', active: false, groupId: -1 }
  ];
  const { ask, toTabs } = loadBackground({
    tabs,
    reply: async (tabId, msg) => {
      if (msg.type !== 'rail-seed-request') return undefined;
      return tabId === 22 ? { prefs } : { prefs: {} };
    }
  });
  await flush();
  assert.deepEqual(toTabs.filter(m => m.msg.type === 'rail-seed-request').map(m => m.tabId).sort(), [21, 22]);
  const pushed = toTabs.filter(m => m.msg.type === 'rail-tabs' && m.tabId === 21);
  assert.equal(pushed.length > 0, true);
  assert.equal(pushed.at(-1).msg.seeded, true);
  assert.equal(pushed.at(-1).msg.position, 'left');
  const snap = await ask({ type: 'rail-init', visible: true }, 21);
  assert.equal(snap.seeded, true);
  assert.equal(snap.lang, 'en');
});

test('a tab that never answers does not keep the settings unlearned', async () => {
  const tabs = [
    { id: 21, index: 0, windowId: 5, title: 'Synthetic frozen', url: '', active: false, groupId: -1 },
    { id: 22, index: 1, windowId: 5, title: 'Synthetic new', url: '', active: true, groupId: -1 }
  ];
  const { ask } = loadBackground({
    tabs,
    reply: (tabId, msg) => (msg.type === 'rail-seed-request' && tabId === 22 ? Promise.resolve({ prefs: {} }) : never())
  });
  await flush();
  assert.equal((await ask({ type: 'rail-init', visible: true }, 22)).seeded, false);
  await new Promise(resolve => setTimeout(resolve, 2000));
  const snap = await ask({ type: 'rail-init', visible: true }, 22);
  assert.equal(snap.seeded, true);
  assert.equal(snap.position, 'right');
});

test('when no open tab knows the settings, the defaults become the session settings', async () => {
  const { ask } = loadBackground({ reply: async () => ({ prefs: {} }) });
  await flush();
  const snap = await ask({ type: 'rail-init', visible: true });
  assert.equal(snap.seeded, true);
  assert.equal(snap.position, 'right');
});

test('a side panel opened after a restart gets the language learned from the rails, not the default', async () => {
  let answer;
  const { listeners } = loadBackground({ reply: (tabId, msg) => (msg.type === 'rail-seed-request'
    ? new Promise(resolve => { answer = () => resolve({ prefs }); }) : never()) });
  await flush();
  const got = new Promise((resolve) => { for (const fn of listeners) fn({ type: 'lang-get' }, {}, resolve); });
  answer();
  assert.equal((await got).lang, 'en');
});

test('the side panel gets an answer about the language even when the tabs cannot be listed', async () => {
  const { listeners } = loadBackground({ queryFails: true });
  const got = new Promise((resolve) => { for (const fn of listeners) fn({ type: 'lang-get' }, {}, resolve); });
  assert.equal((await got).lang, null);
});

test('a rail drop before the next push uses the current window, indices and pin state', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { loadRail, ev } = require('./rail-harness.cjs');
  const tabs = [1, 2, 3, 4, 5].map((id, index) => ({ id, index, windowId: 5, groupId: -1, pinned: false }));
  const { api, ask, events } = loadBackground({ tabs });
  const moves = [];
  api.get = async id => tabs.find(t => t.id === id);
  api.move = async (id, to) => moves.push([id, to.index]);
  const rail = loadRail({ snapshot: { tabs: structuredClone(tabs) } });
  rail.rowOf(2).emit('dragstart', ev({ dataTransfer: { setData() {} } }));
  tabs.shift();
  tabs.forEach((t, i) => { t.index = i; });
  events.Removed(1, { windowId: 5 });
  rail.rowOf(4).emit('drop', ev({ clientY: 10 }));
  rail.rowOf(2).emit('dragend');
  const move = rail.sent.find(m => m.type === 'rail-move');
  await ask(move, 3);
  assert.deepEqual(moves, [[2, 2]]);
  const query = api.query;
  api.query = async q => {
    api.query = query;
    const before = structuredClone(await query(q));
    tabs[0].pinned = true;
    events.Updated(2, { pinned: true }, tabs[0]);
    return before;
  };
  await ask(move, 3);
  tabs[0].pinned = false;
  tabs[2].windowId = 6;
  await ask(move, 3);
  assert.deepEqual(moves, [[2, 2]]);
});

test('a late rail init or push cannot replace the list after a window transfer', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tabs = [{ id: 21, index: 0, windowId: 5, active: true }, { id: 22, index: 1, windowId: 5 }];
  const { api, events, listeners, toTabs } = loadBackground({ tabs });
  const old = Promise.withResolvers();
  const query = api.query;
  api.query = () => old.promise;
  events.Moved(21, { windowId: 5 });
  t.mock.timers.tick(80);
  listeners[0]({ type: 'rail-init', visible: true }, { tab: tabs[0] }, msg => {
    if (msg) toTabs.push({ tabId: 21, msg });
  });
  api.query = query;
  const before = structuredClone(tabs);
  tabs[0].windowId = 6;
  Object.assign(tabs[1], { active: true, index: 0 });
  events.Detached(21, { oldWindowId: 5, oldPosition: 0 });
  events.Attached(21, { newWindowId: 6, newPosition: 0 });
  events.Activated({ windowId: 5, tabId: 22 });
  t.mock.timers.tick(80);
  await new Promise(resolve => setImmediate(resolve));
  old.resolve(before);
  await new Promise(resolve => setImmediate(resolve));
  const pushes = toTabs.filter(m => m.msg.type === 'rail-tabs');
  for (const id of [21, 22]) {
    const received = pushes.filter(m => m.tabId === id);
    assert.deepEqual(received.map(m => Array.from(m.msg.tabs, t => [t.id, t.active])), [[[id, true]]]);
  }
});

test('a tab detached during a rail lookup is neither moved nor closed', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tabs = [{ id: 21, index: 0, windowId: 5 }, { id: 22, index: 1, windowId: 5 }];
  const { api, ask, events } = loadBackground({ tabs });
  const old = Promise.withResolvers();
  const calls = [];
  api.get = () => old.promise.then(list => list[0]);
  api.query = () => old.promise;
  api.move = api.remove = async id => calls.push(id);
  const move = ask({ type: 'rail-move', tabId: 21, targetId: 22, after: true, index: 1 }, 22);
  const close = ask({ type: 'rail-close', tabId: 21 }, 22);
  events.Detached(21, { oldWindowId: 5, oldPosition: 0 });
  old.resolve(tabs);
  await Promise.all([move, close]);
  assert.deepEqual(calls, []);
});
