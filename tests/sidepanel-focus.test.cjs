'use strict';

// サイドパネルの一覧を作り直しても、キーボードのフォーカスが body へ落ちないことを確かめる。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { panel, tab } = require('./sidepanel-harness.cjs');

test('focus stays on the same button of the same row when the list is rebuilt', async () => {
  const p = await panel({ tabs: [tab(1, 0), tab(2, 1), tab(3, 2)] });
  p.buttons(2)[2].focus();
  p.rerender();
  assert.equal(p.document.activeElement, p.buttons(2)[2]);
  p.buttons(3)[1].focus();
  await p.reload([tab(1, 0, { title: 'Renamed' }), tab(2, 1), tab(3, 2)]);
  assert.equal(p.document.activeElement, p.buttons(3)[1]);
});

test('focus moves to the next row when the focused tab is closed, or the previous one at the end', async () => {
  const p = await panel({ tabs: [tab(1, 0), tab(2, 1), tab(3, 2)] });
  p.buttons(2)[2].focus();
  await p.reload([tab(1, 0), tab(3, 1)]);
  assert.equal(p.document.activeElement, p.buttons(3)[2]);
  await p.reload([tab(1, 0)]);
  assert.equal(p.document.activeElement, p.buttons(1)[2]);
});

test('focus returns to the search box when the list becomes empty', async () => {
  const p = await panel({ tabs: [tab(1, 0)] });
  p.buttons(1)[0].focus();
  await p.reload([]);
  assert.equal(p.document.activeElement, p.ids.tabSearch);
});

test('focus stays on the same group header when the list is rebuilt', async () => {
  const groups = [{ id: 7, title: 'Synthetic group', color: 'blue', collapsed: false }];
  const p = await panel({ tabs: [tab(1, 0), tab(2, 1, { groupId: 7 })], groups });
  const header = () => p.list.children.find(n => n.className.startsWith('group-header'));
  header().focus();
  p.rerender();
  assert.equal(p.document.activeElement, header());
});

test('focus outside the list is left alone', async () => {
  const p = await panel({ tabs: [tab(1, 0)] });
  p.ids.newTabButton.focus();
  p.rerender();
  assert.equal(p.document.activeElement, p.ids.newTabButton);
});
