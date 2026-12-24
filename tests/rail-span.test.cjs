'use strict';

// 帯の範囲を動かしても、長さが変わらないことを確かめる。

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadRail, ev } = require('./rail-harness.cjs');

const real = extra => ev({ isTrusted: true, ...extra });

test('sliding the range to an edge and back keeps its length', () => {
  const { document, byClass, sent } = loadRail({ snapshot: { span: { a: 0.3, b: 0.6 } } });
  byClass('cap-m').emit('pointerdown', real({ clientX: 990, clientY: 360 }));
  // 画面の高さは 800。上端・下端の近くを何度か通ってから真ん中へ戻す
  for (const y of [200, 134, 130, 128, 126, 300, 130, 128, 500, 670, 672, 674, 400]) {
    document.emit('pointermove', real({ clientX: 990, clientY: y }));
  }
  document.emit('pointerup', real({ clientX: 990, clientY: 400 }));
  const { span } = sent.filter(m => m.type === 'rail-pref').at(-1);
  assert.ok(Math.abs((span.b - span.a) - 0.3) < 1e-9, `length ${span.b - span.a}`);
});

test('sliding the range close to an edge still snaps to it', () => {
  const { document, rail, byClass } = loadRail({ snapshot: { span: { a: 0.3, b: 0.6 } } });
  byClass('cap-m').emit('pointerdown', real({ clientX: 990, clientY: 360 }));
  document.emit('pointermove', real({ clientX: 990, clientY: 130 }));
  assert.equal(rail.style.top, '0%');
  document.emit('pointermove', real({ clientX: 990, clientY: 670 }));
  assert.equal(rail.style.top, '70%');
});
