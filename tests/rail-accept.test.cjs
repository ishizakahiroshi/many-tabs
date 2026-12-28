'use strict';

// rail.js が background から届いた一覧（rail-tabs）を受けたときの状態と、D&D の移動先の計算を確かめる。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadRail, ev } = require('./rail-harness.cjs');

const tab = (id, index) => ({ id, index, title: `Synthetic ${id}`, url: '', groupId: -1 });
const dataTransfer = () => ({ setData() {}, effectAllowed: '', dropEffect: '' });

test('a snapshot without a free placement puts the floating rail back on its edge', () => {
  const { rail, pushTabs } = loadRail({ snapshot: { free: { x: 0.5, y: 0.5, o: 'h' } } });
  assert.equal(rail.classList.contains('is-free'), true);
  assert.equal(rail.classList.contains('free-h'), true);
  pushTabs([tab(11, 0), tab(12, 1)], { free: null });
  assert.equal(rail.classList.contains('is-free'), false);
  assert.equal(rail.classList.contains('free-h'), false);
});

test('a drop uses the current index of the target tab, not the one from before the drag', () => {
  const tabs = [tab(1, 0), tab(2, 1), tab(3, 2), tab(4, 3)];
  const { rowOf, pushTabs, sent } = loadRail({ snapshot: { tabs } });
  const source = rowOf(2);
  const target = rowOf(4);
  source.emit('dragstart', ev({ dataTransfer: dataTransfer() }));
  // ドラッグ中に先頭のタブが閉じられた（一覧の描き直しはドラッグが終わるまで待つ）
  pushTabs([tab(2, 0), tab(3, 1), tab(4, 2)]);
  assert.equal(rowOf(4), target, 'the list is not rebuilt during the drag');
  target.emit('drop', ev({ clientY: 10, dataTransfer: dataTransfer() }));
  // 4 の後ろへ: 移動後の並びは [3, 4, 2] なので index は 2
  assert.deepEqual(sent.filter(m => m.type === 'rail-move').map(m => [m.tabId, m.index]), [[2, 2]]);
});

test('a drop on a tab that was closed during the drag does nothing', () => {
  const tabs = [tab(1, 0), tab(2, 1), tab(3, 2)];
  const { rowOf, pushTabs, sent } = loadRail({ snapshot: { tabs } });
  const source = rowOf(1);
  const target = rowOf(3);
  source.emit('dragstart', ev({ dataTransfer: dataTransfer() }));
  pushTabs([tab(1, 0), tab(2, 1)]);
  let allowed = false;
  target.emit('dragover', ev({ clientY: 10, dataTransfer: dataTransfer(), preventDefault() { allowed = true; } }));
  assert.equal(allowed, false);
  target.emit('drop', ev({ clientY: 10, dataTransfer: dataTransfer() }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-move'), []);
});

for (const update of ['push', 'visibilitychange']) {
  test(`a late rail-init response cannot undo a newer ${update}`, () => {
    const replies = [];
    const r = loadRail({ onInit: (_, reply) => { replies.push(reply); } });
    const tabs = [{ ...tab(3, 0), pinned: true, active: true }, tab(1, 1)];
    if (update === 'push') r.pushTabs(tabs);
    else {
      r.document.visibilityState = 'hidden';
      r.document.emit('visibilitychange');
      r.document.visibilityState = 'visible';
      r.document.emit('visibilitychange');
      replies[1]({ ...r.snapshot, tabs });
    }
    replies[0]({ ...r.snapshot, tabs: [tab(1, 0), { ...tab(2, 1), active: true }, tab(3, 2)] });
    const rows = r.list.children.filter(n => n.dataset.tabId);
    assert.deepEqual(rows.map(n => n.dataset.tabId), ['3', '1']);
    assert.deepEqual(rows.map(n => n.classList.contains('is-active')), [true, false]);
    assert.equal(r.rowOf(3).children[0].getAttribute('aria-description'), 'currentTab');
  });
}
