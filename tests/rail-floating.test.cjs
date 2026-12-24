'use strict';

// 浮き配置の帯を動かしたとき・もう一度選んだときに、決めた長さと向きが変わらないことを確かめる。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadRail, ev } = require('./rail-harness.cjs');

const rect = (left, top, width, height) =>
  () => ({ left, top, width, height, right: left + width, bottom: top + height });
const real = extra => ev({ isTrusted: true, ...extra });

test('moving a floating band keeps the length set with its end handles', () => {
  const { document, rail, byClass, sent } = loadRail({ snapshot: { free: { x: 0.5, y: 0.5, o: 'h', s: 0.4 } } });
  rail.getBoundingClientRect = rect(300, 386, 400, 28);
  byClass('grip').emit('pointerdown', real({ clientX: 600, clientY: 400 }));
  document.emit('pointermove', real({ clientX: 550, clientY: 450 }));
  document.emit('pointerup', real({ clientX: 550, clientY: 450 }));
  const pref = sent.filter(m => m.type === 'rail-pref').at(-1);
  assert.equal(pref.free.o, 'h');
  assert.equal(pref.free.s, 0.4);
  assert.equal(rail.style.width, '40%');
});

test('choosing "place anywhere" on a band that already floats changes nothing', () => {
  const { byClass, sent } = loadRail({ snapshot: { free: { x: 0.5, y: 0.5, o: 'h', s: 0.4 } } });
  byClass('gear').emit('click', ev());
  const item = byClass('menu').children.find(n => String(n.textContent).includes('placeAnywhere'));
  item.emit('click', ev());
  assert.deepEqual(sent.filter(m => m.type === 'rail-pref'), []);
});
