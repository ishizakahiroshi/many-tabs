'use strict';

// レールのボタンの読み上げ名を確かめる（上下の畳み帯はタイトルを display:none にするので、
// 名前を付けないと、どのタブのボタンも記号 1 文字で読まれる）。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadRail } = require('./rail-harness.cjs');

test('the buttons of a row say which tab they act on', () => {
  const { rowOf } = loadRail({ getMessage: (key, subs = []) => [key, ...subs].join(' ') });
  const name = cls => rowOf(11).children.find(n => n.classList.contains(cls)).getAttribute('aria-label');
  assert.equal(name('main'), 'switchToTab Synthetic A');
  assert.equal(name('more'), 'tabMenuAria Synthetic A');
  assert.equal(name('close'), 'closeTabAria Synthetic A');
});

test('only the current tab is described as current', () => {
  const tabs = [{ id: 11, index: 0, title: 'Synthetic A', url: '', groupId: -1, active: true },
    { id: 12, index: 1, title: 'Synthetic B', url: '', groupId: -1 }];
  const { rowOf } = loadRail({ snapshot: { tabs } });
  const main = id => rowOf(id).children.find(n => n.classList.contains('main'));
  assert.equal(main(11).getAttribute('aria-description'), 'currentTab');
  assert.equal(main(12).getAttribute('aria-description'), null);
});

test('the symbol-only buttons of the band have names', () => {
  const { byClass } = loadRail();
  assert.equal(byClass('new-tab').getAttribute('aria-label'), 'newTab');
  assert.equal(byClass('gear').getAttribute('aria-label'), 'railSettings');
  assert.equal(byClass('ori').getAttribute('aria-label'), 'oriTitle');
});
