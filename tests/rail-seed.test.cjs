'use strict';

// service worker が起き直した background（seeded=false）からの一覧で、レールが知っている設定を
// 既定値へ戻さず、今の設定を送り返すことを確かめる。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadRail, syntheticTabs } = require('./rail-harness.cjs');

// background の代わり: 設定付きの rail-init を受けたら、その設定を覚えたことにして返す
function echoBackground(base) {
  return (msg) => {
    const p = msg.prefs || {};
    if (typeof p.position !== 'string') return { ...base, type: 'rail-tabs', tabs: syntheticTabs() };
    return { ...base, type: 'rail-tabs', tabs: syntheticTabs(), seeded: true, position: p.position,
      autoExpand: p.autoExpand, span: p.span, free: p.free, lang: p.lang,
      tabPref: typeof p.mode === 'string' ? { mode: p.mode } : null };
  };
}
const seedRequests = sent => sent.filter(m => m.type === 'rail-init' && m.prefs && typeof m.prefs.position === 'string');

test('a snapshot from a restarted service worker does not reset settings the rail already knows', () => {
  const first = { seeded: true, position: 'left', span: { a: 0.1, b: 0.9 } };
  let calls = 0;
  const { rail, pushTabs, sent } = loadRail({
    onInit: (msg) => (++calls === 1 ? { tabs: syntheticTabs(), groups: [], mode: 'translucent', autoExpand: false, free: null, lang: null, ...first }
      : echoBackground({ groups: [], mode: 'translucent' })(msg))
  });
  assert.equal(rail.classList.contains('pos-left'), true);
  pushTabs(syntheticTabs(), { seeded: false, position: 'right', span: null });
  assert.equal(rail.classList.contains('pos-left'), true);
  assert.equal(rail.style.top, '10%');
  const seeds = seedRequests(sent);
  assert.equal(seeds.length, 1);
  assert.equal(seeds[0].prefs.position, 'left');
  assert.deepEqual({ ...seeds[0].prefs.span }, { a: 0.1, b: 0.9 });
});

test('a fresh rail takes the defaults from a fresh service worker and does not send them back', () => {
  const { rail, sent } = loadRail({ snapshot: { seeded: false, position: 'left' } });
  assert.equal(rail.classList.contains('pos-left'), true);
  assert.equal(seedRequests(sent).length, 0);
});

test('a setting shared by another tab is kept when the service worker restarts', () => {
  const { rail, dispatch, pushTabs, sent } = loadRail({
    snapshot: { seeded: false },
    onInit: echoBackground({ groups: [], mode: 'translucent' })
  });
  dispatch({ type: 'rail-pref-position', position: 'top' });
  assert.equal(rail.classList.contains('pos-top'), true);
  pushTabs(syntheticTabs(), { seeded: false, position: 'right' });
  assert.equal(rail.classList.contains('pos-top'), true);
  assert.equal(seedRequests(sent).at(-1).prefs.position, 'top');
});

test('the mode chosen for this tab is kept when the service worker forgot it', () => {
  const { rail, pushTabs, sent } = loadRail({
    snapshot: { seeded: true, tabPref: { mode: 'slim' } },
    onInit: (msg) => (msg.prefs && msg.prefs.mode
      ? { tabs: syntheticTabs(), groups: [], mode: 'translucent', position: 'right', seeded: true, tabPref: { mode: msg.prefs.mode } }
      : { tabs: syntheticTabs(), groups: [], mode: 'translucent', position: 'right', seeded: true, tabPref: { mode: 'slim' } })
  });
  assert.equal(rail.classList.contains('is-slim'), true);
  pushTabs(syntheticTabs(), { seeded: true, tabPref: null });
  assert.equal(rail.classList.contains('is-slim'), true);
  assert.equal(sent.filter(m => m.type === 'rail-init' && m.prefs && m.prefs.mode === 'slim').length, 1);
});
