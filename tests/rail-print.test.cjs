'use strict';

// ページの印刷・PDF 保存に、レール（ほかのタブのアイコンやタイトル）が写らないことを確かめる。

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

test('the rail is left out of printed pages', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'rail.js'), 'utf8');
  assert.match(source, /@media print\{[^}]*\.rail[^}]*display:none !important/);
});
