'use strict';
// T-1203（M12 の検証）：おまかせの名前の全組み合わせ（姓80 × 名60 = 4800通り）の検査。
// 企画書「選手作成 ＞ プレイヤーが決めるもの」の名前、docs/api.md 9節 randomName・16節 namePool の M12。
//   1. 姓80・名60で、それぞれ重なりがない。カタカナを含まない。姓と名で合わせて nameMaxLength（6）文字以内
//   2. 4800通りの全部が validateName を通り、整えた名前が元と同じ。名前が同じ文字になる組み合わせがない
//   3. 全4800通りを tools/check.mjs の禁止語・打球の名前の検査に通す（実在の大会・球団・球場・既存の能力名など）。
//      姓と名のつなぎ目をまたいでできる語も見つかる。わざと禁止語を混ぜると失敗することも確かめる
//   4. 実在の人物・既存の作品の登場人物と同じ名前でないかの目視は docs/qa/log.md に書く
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadEngine } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const P = C.player.namePool;
const ROOT = path.resolve(__dirname, '..', '..');
const CHECK = path.join(ROOT, 'tools', 'check.mjs');

const ALL = [];
for (const f of P.family) for (const g of P.given) ALL.push(f + g);
const KATAKANA = /[゠-ヿｦ-ﾟ]/u;

test('名前の材料：姓80・名60、重なりなし、カタカナなし、前の30・30を残している', () => {
  assert.equal(P.family.length, 80);
  assert.equal(P.given.length, 60);
  assert.equal(new Set(P.family).size, 80, '姓の重なり');
  assert.equal(new Set(P.given).size, 60, '名の重なり');
  for (const s of [...P.family, ...P.given]) assert.ok(!KATAKANA.test(s), 'カタカナ: ' + s);
  // M10 の30・30（はじめの30個）は前に残っている
  assert.equal(JSON.stringify(P.family.slice(0, 5)), JSON.stringify(['球野', '快音寺', '白線', '塁川', '投野']));
  assert.equal(JSON.stringify(P.given.slice(0, 5)), JSON.stringify(['ひかる', '歩', '薫', '渚', '遥']));
  assert.equal(ALL.length, 4800);
});

test('名前の全4800通り：6文字以内、validateName を通る、整えても変わらない、同じ文字の名前が2つない', () => {
  let longest = 0;
  for (const n of ALL) {
    const len = Array.from(n).length;
    longest = Math.max(longest, len);
    assert.ok(len <= C.player.nameMaxLength, n + ' は ' + len + ' 文字');
    const v = Dopa.engine.validateName(n, C);
    assert.equal(v.ok, true, n + ' が validateName を通らない: ' + v.error);
    assert.equal(v.name, n, n + ' が整えると変わる');
    assert.equal(n, n.normalize('NFKC'), n + ' は NFKC で変わる文字を含む');
  }
  assert.equal(new Set(ALL).size, ALL.length, '組み合わせで同じ文字の名前ができる');
  assert.ok(longest >= 5, '一番長い名前の長さ（目安）: ' + longest);
});

test('名前の全4800通り：禁止語・打球の名前の検査（tools/check.mjs）に合格する。つなぎ目をまたぐ語も当たる', () => {
  const run = (names) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dopa-names-'));
    try {
      const html = `<!doctype html>\n<html lang="ja"><head><meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>t</title></head>\n<body>\n${names.join('\n')}\n</body></html>\n`;
      fs.mkdirSync(path.join(dir, 'dist'));
      fs.writeFileSync(path.join(dir, 'dist', 'index.html'), html);
      const r = spawnSync(process.execPath, [CHECK, '--dist', path.join(dir, 'dist', 'index.html'), '--no-src'], { encoding: 'utf8' });
      return { status: r.status, out: r.stdout + r.stderr };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
  const ok = run(ALL);
  assert.equal(ok.status, 0, ok.out);
  assert.match(ok.out, /禁止語がない/);
  assert.match(ok.out, /打球の名前がない/);
  // 検査が効いていること：名前の間に禁止語・打球の名前を1行混ぜると落ちる（甲子園・満塁弾を文字コードで組み立てる）
  const kou = String.fromCodePoint(0x7532, 0x5B50, 0x5712);
  const man = String.fromCodePoint(0x6E80, 0x5841, 0x5F3E);
  assert.equal(run([...ALL, kou]).status, 1, '禁止語を混ぜても通った');
  assert.equal(run([...ALL, man]).status, 1, '打球の名前を混ぜても通った');
});
