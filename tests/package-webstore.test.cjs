'use strict';

// scripts/package-webstore.ps1 の出荷ゲートを、合成の作業ツリーで確かめる。
// ZIP は作らない: Compress-Archive を関数で差し替え、そこまで来たら exit 99 で止める。

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const repoRoot = path.join(__dirname, '..');
const REACHED_PACKAGING = 99;

function findPwsh() {
  for (const name of ['pwsh', 'pwsh.exe']) {
    const r = spawnSync(name, ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.Major'], { encoding: 'utf8' });
    if (r.status === 0) return name;
  }
  return null;
}
const pwsh = findPwsh();
// Windows PowerShell 5.1（Windows にだけある）。5.1 の Compress-Archive は ZIP の区切りを \ で書く
function findWindowsPowerShell() {
  if (process.platform !== 'win32') return null;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.Major'], { encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() === '5' ? 'powershell.exe' : null;
}
const windowsPowerShell = findWindowsPowerShell();

const shippedFiles = [
  'manifest.json', 'background.js', 'rail.js', 'rail-config.js', 'sidepanel.html', 'sidepanel.js',
  'styles.css', 'search.html', 'search.js', 'search.css', 'icons/icon16.png', 'icons/icon32.png',
  'icons/icon48.png', 'icons/icon128.png', 'i18n/ja.js', 'i18n/en.js',
  '_locales/ja/messages.json', '_locales/en/messages.json'
];

// 合成の作業ツリーを作る。validateExit は差し替えた validate-extension.ps1 の終了コード（null なら置かない）
function fakeRepo({ validateExit = 0, leak = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'many-tabs-pkg-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.copyFileSync(path.join(repoRoot, 'scripts', 'package-webstore.ps1'), path.join(dir, 'scripts', 'package-webstore.ps1'));
  fs.copyFileSync(path.join(repoRoot, 'scripts', 'secrets-scan.mjs'), path.join(dir, 'scripts', 'secrets-scan.mjs'));
  if (validateExit !== null) {
    fs.writeFileSync(path.join(dir, 'scripts', 'validate-extension.ps1'), `exit ${validateExit}\n`);
  }
  for (const file of shippedFiles) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file === 'manifest.json' ? '{"version":"0.0.0"}\n' : '// synthetic\n');
  }
  if (leak) {
    // 構造パターン（RFC1918）に当たる合成値。この行自体が走査に当たらないよう実行時に組み立てる
    fs.appendFileSync(path.join(dir, 'rail.js'), `// ${['192', '168', '0', '1'].join('.')}\n`);
  }
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`);
  };
  git('init', '-q');
  git('add', '-A');
  return dir;
}

function runPackage(dir, cwd, shell = pwsh) {
  const env = { ...process.env };
  delete env.KB_ROOT;
  delete env.FAMILY_ROOT;
  const script = path.join(dir, 'scripts', 'package-webstore.ps1').replace(/'/g, "''");
  const command = [
    // exit はスクリプトだけを抜けるので、プロセスごと終わらせる
    `function Compress-Archive { [Environment]::Exit(${REACHED_PACKAGING}) }`,
    `& '${script}'`
  ].join('; ');
  return spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: cwd || dir, env, encoding: 'utf8', timeout: 120000
  });
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

const opts = { skip: pwsh ? false : 'pwsh is not available' };

test('a failing validate-extension.ps1 stops packaging', opts, () => {
  const dir = fakeRepo({ validateExit: 1 });
  try {
    const r = runPackage(dir);
    assert.notEqual(r.status, REACHED_PACKAGING, 'packaging continued after validation failed');
    assert.notEqual(r.status, 0);
    assert.match(r.stderr + r.stdout, /validate-extension failed/);
  } finally { cleanup(dir); }
});

test('a missing validate-extension.ps1 stops packaging', opts, () => {
  const dir = fakeRepo({ validateExit: null });
  try {
    const r = runPackage(dir);
    assert.notEqual(r.status, REACHED_PACKAGING, 'packaging continued without validation');
    assert.notEqual(r.status, 0);
  } finally { cleanup(dir); }
});

test('a secrets-scan hit stops packaging and leaves no staging copy', opts, () => {
  const dir = fakeRepo({ leak: true });
  try {
    const r = runPackage(dir);
    assert.notEqual(r.status, REACHED_PACKAGING, 'packaging continued after secrets-scan found a hit');
    assert.match(r.stderr + r.stdout, /secrets-scan blocked packaging/);
    assert.equal(fs.existsSync(path.join(dir, 'dist', 'staging')), false, 'files were copied before the scan');
  } finally { cleanup(dir); }
});

test('the secrets-scan gate covers the whole repository when run from scripts/', opts, () => {
  const dir = fakeRepo({ leak: true });
  try {
    const r = runPackage(dir, path.join(dir, 'scripts'));
    assert.notEqual(r.status, REACHED_PACKAGING, 'the scan only looked at scripts/');
    assert.match(r.stderr + r.stdout, /secrets-scan blocked packaging/);
  } finally { cleanup(dir); }
});

test('a clean tree with a passing validation reaches packaging', opts, () => {
  const dir = fakeRepo();
  try {
    const r = runPackage(dir);
    assert.equal(r.status, REACHED_PACKAGING, r.stderr + r.stdout);
  } finally { cleanup(dir); }
});

test('Windows PowerShell 5.1 refuses to package', { skip: windowsPowerShell ? false : 'Windows PowerShell 5.1 is not available' }, () => {
  const dir = fakeRepo();
  try {
    const r = runPackage(dir, undefined, windowsPowerShell);
    assert.notEqual(r.status, REACHED_PACKAGING, 'packaging continued under Windows PowerShell 5.1');
    assert.notEqual(r.status, 0);
    assert.equal(fs.existsSync(path.join(dir, 'dist')), false, 'files were written before the version check');
  } finally { cleanup(dir); }
});
