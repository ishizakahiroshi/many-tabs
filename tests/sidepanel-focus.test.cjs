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

test('a click cannot close a tab that moved out while the button was held', async () => {
  const tabs = [tab(1, 0), tab(2, 1)];
  const p = await panel({ tabs });
  const close = p.buttons(2)[2];
  p.document.emit('pointerdown', { target: close });
  tabs.pop();
  p.events.Detached(2, { oldWindowId: 1, oldPosition: 1 });
  p.document.emit('pointerup');
  close.emit('click', { stopPropagation() {} });
  await p.settle();
  assert.deepEqual(p.calls, []);
});

test('a late refresh cannot restore a closed tab after cancelling a drag', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tabs = [tab(1, 0, { active: true }), tab(2, 1), tab(3, 2)];
  const p = await panel({ tabs });
  const old = Promise.withResolvers();
  const query = p.api.query;
  p.api.query = () => old.promise;
  p.ids.refreshButton.emit('click');
  await p.settle();
  p.api.query = query;
  const source = p.row(2);
  source.emit('dragstart', { dataTransfer: { setData() {} } });
  await p.reload([tab(3, 0, { pinned: true, active: true }), tab(2, 1)]);
  assert.equal(p.row(2), source);
  source.emit('dragend');
  t.mock.timers.tick(0);
  const selected = () => p.list.children.filter(n => n.className.includes('is-active')).map(n => n.dataset.tabId);
  assert.deepEqual(selected(), ['3']);
  old.resolve(tabs);
  await p.settle();
  assert.deepEqual(selected(), ['3']);
  assert.equal(p.buttons(3)[0].attributes['aria-description'], 'currentTab');
  assert.equal(p.row(1), undefined);
  assert.deepEqual(p.calls, []);
});
