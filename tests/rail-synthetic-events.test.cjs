'use strict';

// rail.js を合成の DOM と chrome で動かし、ページが投げる合成イベント（isTrusted=false）で
// レールが開かないこと・ドラッグが動かないこと、展開直後のクリックでタブを閉じないことを確かめる。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadRail, ev } = require('./rail-harness.cjs');

test('a synthetic mousemove at the edge does not open the rail', () => {
  const { document, rail } = loadRail({ autoExpand: true });
  document.emit('mousemove', ev({ isTrusted: false, clientX: 998, clientY: 200 }));
  assert.equal(rail.classList.contains('is-open'), false);
});

test('a real mousemove at the edge still opens the rail', () => {
  const { document, rail } = loadRail({ autoExpand: true });
  document.emit('mousemove', ev({ isTrusted: true, clientX: 998, clientY: 200 }));
  assert.equal(rail.classList.contains('is-open'), true);
});

test('a click on a row right after the rail opens does not close or switch tabs', () => {
  const { document, rail, byClass, sent, clock } = loadRail({ autoExpand: true });
  document.emit('mousemove', ev({ isTrusted: true, clientX: 998, clientY: 200 }));
  assert.equal(rail.classList.contains('is-open'), true);
  const close = byClass('close');
  const main = byClass('main');
  clock.now += 50;
  close.emit('click', ev({ isTrusted: true }));
  main.emit('click', ev({ isTrusted: true }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-close' || m.type === 'rail-activate'), []);
  clock.now += 1000;
  close.emit('click', ev({ isTrusted: true }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-close').map(m => m.tabId), [11]);
});

test('a click on the collapsed band works when the rail never opened', () => {
  const { byClass, sent } = loadRail({ autoExpand: false });
  byClass('main').emit('click', ev({ isTrusted: true }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-activate').map(m => m.tabId), [11]);
});

test('the page stylesheet cannot hide the rail host while it still takes clicks', () => {
  const { document } = loadRail({ autoExpand: false });
  const css = document.documentElement.children[0].style.cssText;
  // ページの CSS の !important より、要素の style 属性の !important が勝つ
  for (const prop of ['opacity', 'visibility', 'filter', 'clip-path', 'mask', 'transform', 'translate',
    'rotate', 'scale', 'mix-blend-mode', '-webkit-mask-box-image', 'z-index', 'pointer-events', 'position', 'inset']) {
    assert.match(css, new RegExp(`(^|;)\\s*${prop}\\s*:[^;]*!important`), prop);
  }
});

test('host properties the list does not name are reset too, before the listed ones', () => {
  const { document } = loadRail({ autoExpand: false });
  const decls = document.documentElement.children[0].style.cssText.split(';').map(d => d.trim()).filter(Boolean);
  // 名前を挙げていない見え方の指定（-webkit-* の新しいものなど）も、最初の all でまとめて既定に戻す。
  // all は後ろの宣言を打ち消さないよう先頭に置く
  assert.equal(decls[0], 'all:initial !important');
  assert.equal(decls.filter(d => d.startsWith('all:')).length, 1);
});

test('synthetic pointer events do not drive a grip drag', () => {
  const { document, rail, byClass, sent } = loadRail({ autoExpand: true });
  byClass('grip').emit('pointerdown', ev({ isTrusted: true, clientX: 990, clientY: 400 }));
  document.emit('pointermove', ev({ isTrusted: false, clientX: 100, clientY: 400 }));
  assert.equal(rail.classList.contains('is-dock-dragging'), false);
  document.emit('pointerup', ev({ isTrusted: false, clientX: 100, clientY: 400 }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-pref'), []);
});

test('a synthetic pointerdown on the grip does not start a drag', () => {
  const { document, rail, byClass } = loadRail({ autoExpand: true });
  byClass('grip').emit('pointerdown', ev({ isTrusted: false, clientX: 990, clientY: 400 }));
  document.emit('pointermove', ev({ isTrusted: true, clientX: 100, clientY: 400 }));
  assert.equal(rail.classList.contains('is-dock-dragging'), false);
});

test('a synthetic pointerdown on a span cap does not start a span drag', () => {
  const { rail, byClass } = loadRail({ autoExpand: true });
  byClass('cap-a').emit('pointerdown', ev({ isTrusted: false, clientX: 990, clientY: 10 }));
  assert.equal(rail.classList.contains('is-span-drag'), false);
});
