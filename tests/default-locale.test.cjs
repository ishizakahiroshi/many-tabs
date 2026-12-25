'use strict';

// 日本語でも英語でもない Chrome で、画面の文が英語になることを確かめる。
// chrome.i18n は、UI の言語（地域つき → 地域なし）の _locales に無い文言を default_locale から引く。

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

function messageFor(uiLanguage, key) {
  for (const code of [uiLanguage.replace('-', '_'), uiLanguage.split('-')[0], manifest.default_locale]) {
    const file = path.join(root, '_locales', code, 'messages.json');
    if (!fs.existsSync(file)) continue;
    const entry = JSON.parse(fs.readFileSync(file, 'utf8'))[key];
    if (entry) return entry.message;
  }
  return '';
}

for (const [uiLanguage, expected] of [
  ['fr', 'Open tab list'], ['zh-CN', 'Open tab list'],
  ['en-US', 'Open tab list'], ['ja', 'タブ一覧を開く']]) {
  test(`Chrome in ${uiLanguage} shows "${expected}"`, () => {
    assert.equal(messageFor(uiLanguage, 'openTabList'), expected);
  });
}
