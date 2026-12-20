'use strict';
// T-1705（M17、D-198）：版の4か所がそろっていることの回帰テスト（企画書 S1「正は config.meta.version。企画書の2か所と changelog を合わせる」）。
// - config.meta.version（正）
// - docs/game-design.md の冒頭「バージョン：」と「概要・コンセプト」の表の「バージョン」の行の先頭
// - docs/changelog.md の一番上の「## 版（日付）」
// 版の数字はここに書かない（config から読む）。版の形は G-09（0.2 か 0.2.1）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function configVersion() {
  const sandbox = { Dopa: {} };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/engine/config.js'), sandbox, { filename: 'src/engine/config.js' });
  return sandbox.Dopa.config.meta.version;
}

const version = configVersion();

test('config.meta.version は G-09 の形（0.2 か 0.2.1）', () => {
  assert.equal(typeof version, 'string');
  assert.match(version, /^\d+\.\d+(\.\d+)?$/);
});

test('企画書の冒頭の「バージョン：」が config の版', () => {
  const m = read('docs/game-design.md').match(/^バージョン：(\S+)\s*$/m);
  assert.ok(m, '冒頭の「バージョン：」の行が見つかりません');
  assert.equal(m[1], version);
});

test('企画書の「概要・コンセプト」の表の「バージョン」の行が config の版で始まり、タイトルの表示も同じ版', () => {
  const m = read('docs/game-design.md').match(/^\| バージョン \| (\d+\.\d+(?:\.\d+)?)（タイトル画面に「(ver [^」]+)」と出す/m);
  assert.ok(m, '表の「バージョン」の行が見つかりません');
  assert.equal(m[1], version);
  assert.equal(m[2], 'ver ' + version);
});

test('docs/changelog.md の一番上の版が config の版（新しい順で、日付つき）', () => {
  const heads = [...read('docs/changelog.md').matchAll(/^## (\d+\.\d+(?:\.\d+)?)（(\d{4}-\d{2}-\d{2})）\s*$/gm)];
  assert.ok(heads.length >= 1, '「## 版（日付）」の見出しがありません');
  assert.equal(heads[0][1], version);
  // 新しい順：日付が下へ向かって古くなる（同じ日は可）
  for (let i = 1; i < heads.length; i++) assert.ok(heads[i][2] <= heads[i - 1][2], `${heads[i][1]} の日付が ${heads[i - 1][1]} より新しい`);
  // 同じ版が2回ない
  assert.equal(new Set(heads.map((h) => h[1])).size, heads.length);
  // 各版の下に遊ぶ人向けの行が1〜3行
  const body = read('docs/changelog.md').split(/^## /m).slice(1);
  for (const b of body) {
    const lines = b.split('\n').filter((l) => /^- /.test(l));
    assert.ok(lines.length >= 1 && lines.length <= 3, `「## ${b.split('\n')[0]}」の行が ${lines.length} 行（1〜3行のはず）`);
  }
});
