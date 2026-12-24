'use strict';

// 畳んだ帯でアイコンに重ねたときのタイトルラベルと、横向きに浮いた帯の行の当たり判定を確かめる。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadRail, ev } = require('./rail-harness.cjs');

const tab = (id, index) => ({ id, index, title: `Synthetic ${id}`, url: '', groupId: -1 });
const rect = (left, top, width, height) =>
  () => ({ left, top, width, height, right: left + width, bottom: top + height });
const real = extra => ev({ isTrusted: true, ...extra });
const dataTransfer = () => ({ setData() {}, effectAllowed: '', dropEffect: '' });

// 横向きに浮いた帯: x=300〜560・y=400〜428、行は 40px ずつ横に並ぶ
function floatingHorizontal() {
  const tabs = [tab(1, 0), tab(2, 1), tab(3, 2)];
  const r = loadRail({ snapshot: { tabs, free: { x: 0.5, y: 0.5, o: 'h' } } });
  r.rail.getBoundingClientRect = rect(300, 400, 260, 28);
  r.list.getBoundingClientRect = rect(340, 400, 120, 28);
  tabs.forEach((t, i) => { r.rowOf(t.id).getBoundingClientRect = rect(340 + i * 40, 400, 40, 28); });
  return r;
}

test('the title label on a horizontal floating band names the icon under the pointer', () => {
  const { document, byClass } = floatingHorizontal();
  document.emit('mousemove', real({ clientX: 440, clientY: 414 }));
  assert.equal(byClass('tip').hidden, false);
  assert.equal(byClass('tip').textContent, 'Synthetic 3');
});

test('a drop on a horizontal floating band uses the left and right halves of the icon', () => {
  const { rowOf, sent } = floatingHorizontal();
  rowOf(1).emit('dragstart', ev({ dataTransfer: dataTransfer() }));
  // 3 の左半分（上下では下半分）へ落とす: 3 の前 = 移動後の並び [2, 1, 3]
  rowOf(3).emit('drop', ev({ clientX: 425, clientY: 420, dataTransfer: dataTransfer() }));
  assert.deepEqual(sent.filter(m => m.type === 'rail-move').map(m => [m.tabId, m.index]), [[1, 1]]);
});

test('no title label for a row scrolled out of the list behind another button', () => {
  const { document, list, rowOf, byClass } = loadRail();
  list.getBoundingClientRect = rect(956, 40, 44, 700);
  rowOf(11).getBoundingClientRect = rect(956, 40, 44, 30);
  rowOf(12).getBoundingClientRect = rect(956, 760, 44, 30); // 一覧の下端より外（歯車の裏）
  document.emit('mousemove', real({ clientX: 980, clientY: 50 }));
  assert.equal(byClass('tip').textContent, 'Synthetic A');
  document.emit('mousemove', real({ clientX: 980, clientY: 770 }));
  assert.equal(byClass('tip').hidden, true);
});

test('leaving the window clears the title label and the band shown only while the pointer is near', () => {
  const { document, list, rail, rowOf, byClass } = loadRail({ snapshot: { mode: 'hidden' } });
  list.getBoundingClientRect = rect(956, 40, 44, 700);
  rowOf(11).getBoundingClientRect = rect(956, 40, 44, 30);
  document.emit('mousemove', real({ clientX: 980, clientY: 50 }));
  assert.equal(byClass('tip').hidden, false);
  assert.equal(rail.classList.contains('is-peek'), true);
  document.documentElement.emit('mouseleave', real({}));
  assert.equal(byClass('tip').hidden, true);
  assert.equal(rail.classList.contains('is-peek'), false);
});
