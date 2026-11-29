'use strict';

// scripts/secrets-scan.mjs を合成の git リポジトリで動かし、ゲートの終了コードを確かめる。

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const scanner = path.join(__dirname, '..', 'scripts', 'secrets-scan.mjs');

// 構造パターン（RFC1918）に当たる合成値。この行自体が走査に当たらないよう実行時に組み立てる
const leak = `// ${['192', '168', '0', '1'].join('.')}\n`;

function fakeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'many-tabs-scan-'));
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'root.js'), leak);
  fs.writeFileSync(path.join(dir, 'sub', 'clean.js'), '// synthetic\n');
  const r = spawnSync('git', ['init', '-q'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const a = spawnSync('git', ['add', '-A'], { cwd: dir, encoding: 'utf8' });
  assert.equal(a.status, 0, a.stderr);
  return dir;
}

function scan(cwd, args, extraEnv = {}) {
  const env = { ...process.env };
  delete env.KB_ROOT;
  delete env.FAMILY_ROOT;
  Object.assign(env, extraEnv);
  return spawnSync(process.execPath, [scanner, ...args], { cwd, env, encoding: 'utf8', timeout: 60000 });
}

test('--all-tracked from a subdirectory still scans the whole repository', () => {
  const dir = fakeRepo();
  try {
    const r = scan(path.join(dir, 'sub'), ['--all-tracked', '--block']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('--staged from a subdirectory still opens staged files at the repository root', () => {
  const dir = fakeRepo();
  try {
    const r = scan(path.join(dir, 'sub'), ['--staged', '--block']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('KB_ROOT set to a missing folder stops the scan with exit 2', () => {
  const dir = fakeRepo();
  try {
    fs.rmSync(path.join(dir, 'root.js'));
    spawnSync('git', ['add', '-A'], { cwd: dir });
    const r = scan(dir, ['--all-tracked', '--block'], { KB_ROOT: path.join(dir, 'no-such-kb') });
    assert.equal(r.status, 2, r.stdout + r.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('FAMILY_ROOT set without people.csv stops the scan with exit 2', () => {
  const dir = fakeRepo();
  try {
    fs.rmSync(path.join(dir, 'root.js'));
    spawnSync('git', ['add', '-A'], { cwd: dir });
    const r = scan(dir, ['--all-tracked', '--block'], { FAMILY_ROOT: path.join(dir, 'no-such-family') });
    assert.equal(r.status, 2, r.stdout + r.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('unset KB_ROOT and FAMILY_ROOT keep the structural-only scan', () => {
  const dir = fakeRepo();
  try {
    fs.rmSync(path.join(dir, 'root.js'));
    spawnSync('git', ['add', '-A'], { cwd: dir });
    const r = scan(dir, ['--all-tracked', '--block']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
