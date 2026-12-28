'use strict';

// サイドパネルの D&D が、ドラッグ中に変わった一覧から移動先を計算することを確かめる。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { panel, tab } = require('./sidepanel-harness.cjs');

const event = extra => ({ clientY: 10, dataTransfer: { setData() {} }, preventDefault() {}, ...extra });

test('a drop uses the current index of the target tab, not the one from before the drag', async () => {
  const p = await panel({ tabs: [tab(1, 0), tab(2, 1), tab(3, 2), tab(4, 3)] });
  const target = p.row(4);
  p.row(2).emit('dragstart', event());
  // ドラッグ中に先頭のタブが閉じられた（一覧の作り直しはドラッグが終わるまで待つ）
  await p.reload([tab(2, 0), tab(3, 1), tab(4, 2)]);
  assert.equal(p.row(4), target, 'the list is not rebuilt during the drag');
  target.emit('drop', event());
  await p.settle();
  // 4 の後ろへ: 移動後の並びは [3, 4, 2] なので index は 2
  assert.deepEqual(p.calls.map(([name, id, to]) => [name, id, to.index]), [['move', 2, 2]]);
});

test('a drop on a tab that was closed during the drag does nothing', async () => {
  const p = await panel({ tabs: [tab(1, 0), tab(2, 1), tab(3, 2)] });
  const target = p.row(3);
  p.row(1).emit('dragstart', event());
  await p.reload([tab(1, 0), tab(2, 1)]);
  let allowed = false;
  target.emit('dragover', event({ preventDefault() { allowed = true; } }));
  assert.equal(allowed, false);
  target.emit('drop', event());
  await p.settle();
  assert.deepEqual(p.calls, []);
});

test('a drop just after a close uses the new indices before the scheduled refresh', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tabs = [1, 2, 3, 4, 5].map((id, i) => tab(id, i));
  const p = await panel({ tabs });
  p.row(2).emit('dragstart', event());
  tabs.shift();
  tabs.forEach((t, i) => { t.index = i; });
  p.events.Removed(1, { windowId: 1 });
  p.row(4).emit('drop', event());
  p.row(2).emit('dragend');
  await p.settle();
  assert.deepEqual(p.calls.map(([name, id, to]) => [name, id, to.index]), [['move', 2, 2]]);
});

test('a drop on a newly pinned tab does not cross the pinned boundary', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tabs = [tab(1, 0, { windowId: 1 }), tab(2, 1), tab(3, 2)];
  const p = await panel({ tabs });
  p.row(3).emit('dragstart', event());
  tabs[0].pinned = true;
  p.events.Updated(1, { pinned: true }, tabs[0]);
  p.row(1).emit('drop', event());
  p.row(3).emit('dragend');
  await p.settle();
  assert.deepEqual(p.calls, []);
});

test('a tab detached while checking the drop is not moved in its new window', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tabs = [tab(1, 0), tab(2, 1)];
  const p = await panel({ tabs });
  const old = Promise.withResolvers();
  p.api.query = () => old.promise;
  p.row(1).emit('dragstart', event());
  p.row(2).emit('drop', event());
  p.row(1).emit('dragend');
  await p.settle();
  p.events.Detached(1, { oldWindowId: 1, oldPosition: 0 });
  old.resolve(tabs);
  await p.settle();
  assert.deepEqual(p.calls, []);
});
