'use strict';

// サイドパネルのメニューをキーボードだけで使えることと、グループ見出しの読み上げの状態を確かめる。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { panel, tab } = require('./sidepanel-harness.cjs');

const click = { stopPropagation() {} };
const items = p => p.ids.menu.querySelectorAll('button');

test('Escape on a tab menu returns focus to the button that opened it', async () => {
  const p = await panel({ tabs: [tab(1, 0), tab(2, 1)] });
  p.buttons(2)[1].emit('click', click);
  assert.equal(p.document.activeElement, items(p)[0]);
  await p.reload([tab(1, 0, { title: 'Renamed' }), tab(2, 1)]); // 開いている間に行が作り直されても戻る
  p.key('Escape');
  assert.equal(p.ids.menu.hidden, true);
  assert.equal(p.document.activeElement, p.buttons(2)[1]);
});

test('choosing a menu item returns focus to the button that opened the menu', async () => {
  const p = await panel({ tabs: [tab(1, 0), tab(2, 1)] });
  p.buttons(1)[1].emit('click', click);
  items(p)[0].emit('click', click);
  assert.equal(p.document.activeElement, p.buttons(1)[1]);
  p.ids.langButton.emit('click', click);
  items(p)[0].emit('click', click);
  assert.equal(p.document.activeElement, p.ids.langButton);
});

test('arrow keys, Home and End move between menu items', async () => {
  const p = await panel({ tabs: [tab(1, 0)] });
  p.buttons(1)[1].emit('click', click);
  const all = items(p);
  p.key('ArrowDown');
  assert.equal(p.document.activeElement, all[1]);
  p.key('ArrowUp');
  p.key('ArrowUp');
  assert.equal(p.document.activeElement, all.at(-1));
  p.key('ArrowDown');
  assert.equal(p.document.activeElement, all[0]);
  p.key('End');
  assert.equal(p.document.activeElement, all.at(-1));
  p.key('Home');
  assert.equal(p.document.activeElement, all[0]);
});

test('a collapsed group is announced as open while a search shows its tabs', async () => {
  const groups = [{ id: 7, title: 'Synthetic group', color: 'blue', collapsed: true }];
  const p = await panel({ tabs: [tab(1, 0, { groupId: 7 })], groups });
  const header = () => p.list.children.find(n => n.className.startsWith('group-header'));
  assert.equal(header().attributes['aria-expanded'], 'false');
  p.ids.tabSearch.value = 'synthetic';
  p.rerender();
  assert.ok(p.row(1));
  assert.equal(header().attributes['aria-expanded'], 'true');
  assert.equal(header().className.includes('is-collapsed'), false);
});
