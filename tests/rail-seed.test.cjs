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

test('a rail that knows the settings answers the seed request with them', () => {
  const { dispatch } = loadRail({ snapshot: { seeded: true, position: 'left', lang: null } });
  const reply = dispatch({ type: 'rail-seed-request' });
  assert.equal(reply.prefs.position, 'left');
  assert.equal('lang' in reply.prefs, true);
});

test('a rail that does not know the settings answers the seed request without them', () => {
  const { dispatch } = loadRail({ snapshot: { seeded: false } });
  const reply = dispatch({ type: 'rail-seed-request' });
  assert.equal('position' in reply.prefs, false);
});

test('a change on a rail that did not know the settings sends only that change', () => {
  const { byClass, dispatch, sent } = loadRail({ snapshot: { seeded: false } });
  byClass('cap-m').emit('dblclick', {});
  const pref = sent.filter(m => m.type === 'rail-pref').at(-1);
  assert.equal(pref.known, false);
  assert.equal('span' in pref, true);
  for (const key of ['position', 'autoExpand', 'free', 'lang']) assert.equal(key in pref, false, key);
  assert.equal('position' in dispatch({ type: 'rail-seed-request' }).prefs, false);
});

test('a change on a rail that knew the settings sends all of them', () => {
  const { byClass, sent } = loadRail({ snapshot: { seeded: true } });
  byClass('cap-m').emit('dblclick', {});
  const pref = sent.filter(m => m.type === 'rail-pref').at(-1);
  assert.equal(pref.known, true);
  for (const key of ['position', 'autoExpand', 'span', 'free', 'lang']) assert.equal(key in pref, true, key);
});

test('a setting broadcast before the service worker learned the settings does not make the rail think it knows them', () => {
  const { dispatch } = loadRail({ snapshot: { seeded: false } });
  dispatch({ type: 'rail-pref-position', position: 'top', seeded: false });
  assert.equal('position' in dispatch({ type: 'rail-seed-request' }).prefs, false);
});

test('a one-setting broadcast after seeding makes a rail that did not know the settings fetch all of them', () => {
  const { dispatch, sent } = loadRail({ snapshot: { seeded: false, position: 'right' } });
  const initsBefore = sent.filter(m => m.type === 'rail-init').length;
  dispatch({ type: 'rail-pref-auto', autoExpand: true, seeded: true });
  // 1 項目だけでは、ほかの項目が既定値のまま。全部の値を取り直すまで、知っていることにしない
  assert.equal('position' in dispatch({ type: 'rail-seed-request' }).prefs, false);
  assert.equal(sent.filter(m => m.type === 'rail-init').length, initsBefore + 1);
});

test('the full snapshot fetched after a one-setting broadcast makes the rail know the settings', () => {
  let calls = 0;
  const { rail, dispatch } = loadRail({
    onInit: () => (++calls === 1
      ? { tabs: syntheticTabs(), groups: [], mode: 'translucent', position: 'right', autoExpand: false, span: null, free: null, lang: null, seeded: false }
      : { tabs: syntheticTabs(), groups: [], mode: 'translucent', position: 'left', autoExpand: true, span: null, free: null, lang: null, seeded: true })
  });
  dispatch({ type: 'rail-pref-auto', autoExpand: true, seeded: true });
  assert.equal(rail.classList.contains('pos-left'), true);
  const reply = dispatch({ type: 'rail-seed-request' });
  assert.equal(reply.prefs.position, 'left');
  assert.equal(reply.prefs.autoExpand, true);
});

test('a change on a site with a position override does not send the override as the session position', () => {
  const { byClass, sent } = loadRail({
    snapshot: { seeded: true, position: 'right', overrides: { 'example.test': { position: 'left', autoExpand: true } } }
  });
  assert.equal(byClass('rail').classList.contains('pos-left'), true);
  byClass('cap-m').emit('dblclick', {});
  const pref = sent.filter(m => m.type === 'rail-pref').at(-1);
  assert.equal('span' in pref, true);
  for (const key of ['position', 'autoExpand', 'free']) assert.equal(key in pref, false, key);
  assert.equal(pref.known, false);
});

// サイト別の位置固定があるページで、グリップを同じ辺に沿って動かす（合成値）
function dragGrip({ byClass, document }, from, to) {
  const at = p => ({ isTrusted: true, button: 0, clientX: p.x, clientY: p.y, preventDefault() {}, stopPropagation() {} });
  byClass('grip').emit('pointerdown', at(from));
  document.emit('pointermove', at(to));
  document.emit('pointerup', at(to));
}
const overrideSite = {
  seeded: true, position: 'right', span: { a: 0.2, b: 0.6 }, free: { x: 0.5, y: 0.5, o: 'v' },
  overrides: { 'example.test': { position: 'left' } }
};

test('a drag along the same edge on a site with a position override does not clear the session floating placement', () => {
  const r = loadRail({ snapshot: overrideSite });
  assert.equal(r.rail.classList.contains('pos-left'), true);
  dragGrip(r, { x: 5, y: 300 }, { x: 5, y: 500 });
  const pref = r.sent.filter(m => m.type === 'rail-pref').at(-1);
  assert.equal('span' in pref, true);
  // このページの帯が浮いていないのはサイト別の固定のためで、セッションの浮き配置を外す操作ではない
  assert.equal('free' in pref, false);
});

test('dragging the band off the edge on a site with a position override still sends the new floating placement', () => {
  const r = loadRail({ snapshot: overrideSite });
  dragGrip(r, { x: 5, y: 300 }, { x: 500, y: 400 });
  const pref = r.sent.filter(m => m.type === 'rail-pref').at(-1);
  assert.equal(pref.free !== null && typeof pref.free === 'object', true);
});
