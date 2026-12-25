'use strict';

// 日本語入力の変換中に Esc を押しても（変換の取り消し）、打った検索語が消えないことを確かめる。

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { panel, tab } = require('./sidepanel-harness.cjs');

test('Escape during an IME composition keeps the side panel search', async () => {
  const p = await panel({ tabs: [tab(1, 0)] });
  p.ids.tabSearch.value = 'synthetic';
  p.ids.tabSearch.focus();
  p.key('Escape', { isComposing: true });
  assert.equal(p.ids.tabSearch.value, 'synthetic');
  p.key('Escape');
  assert.equal(p.ids.tabSearch.value, '');
});

test('Escape during an IME composition keeps the rail search', () => {
  const handlers = {};
  const input = { value: 'synthetic', addEventListener(type, fn) { handlers[type] = fn; }, focus() {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'search.js'), 'utf8'), {
    document: { querySelector: () => input, hasFocus: () => false },
    window: { addEventListener() {} },
    chrome: { tabs: { getCurrent: async () => null } }
  });
  handlers.keydown({ key: 'Escape', isComposing: true });
  assert.equal(input.value, 'synthetic');
  handlers.keydown({ key: 'Escape', isComposing: false });
  assert.equal(input.value, '');
});
