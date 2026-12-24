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
