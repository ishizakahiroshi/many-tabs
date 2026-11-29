'use strict';

// service worker が起き直した直後の background.js が、最初に届いたレールの設定を覚え直すことを確かめる。
// background.js を合成の chrome で動かす（値はすべて合成）。

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

function loadBackground() {
  const listeners = [];
  const event = { addListener() {} };
  const chrome = {
    i18n: { getMessage: key => key },
    sidePanel: { setPanelBehavior: () => Promise.resolve() },
    runtime: { onMessage: { addListener(fn) { listeners.push(fn); } } },
    tabs: {
      query: async () => [{ id: 21, index: 0, windowId: 5, title: 'Synthetic', url: '', active: true, groupId: -1 }],
      sendMessage: () => Promise.resolve()
    },
    tabGroups: { query: async () => [] }
  };
  for (const name of ['Created', 'Removed', 'Updated', 'Moved', 'Attached', 'Detached', 'Activated', 'Replaced']) {
    chrome.tabs['on' + name] = event;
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
  return { ask };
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

test('a full rail-pref from a rail also counts as the session settings', async () => {
  const { ask } = loadBackground();
  await ask({ type: 'rail-pref', mode: 'translucent', position: 'top', autoExpand: false, span: null, free: null, lang: null });
  const snap = await ask({ type: 'rail-init', visible: true, prefs });
  assert.equal(snap.seeded, true);
  assert.equal(snap.position, 'top');
});
