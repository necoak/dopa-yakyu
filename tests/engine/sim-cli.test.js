'use strict';
// T-801（M8、D-071 (3)）：tools/sim.mjs の --big-bonus（I3・I8・I9 と上位の内訳・全国優勝の回数に使う行のボーナスを変える参考の測定）
// docs/api.md 14節。人数をごく小さくして（--scale）、行の選び方と引数の検査だけを確かめる（値の合否は見ない）
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SIM = path.resolve(__dirname, '..', '..', 'tools', 'sim.mjs');

function run(args) {
  const r = spawnSync(process.execPath, [SIM].concat(args), { encoding: 'utf8', timeout: 120000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

const near = (a, b) => Math.abs(a - b) < 1e-9;

test('--big-bonus 0.135：I3・I8・I9 はその行で測り、ほかの不変条件の行は変えない（JSON）', () => {
  const r = run(['--big-bonus', '0.135', '--scale', '0.002', '--workers', '1', '--json']);
  assert.ok(r.code === 0 || r.code === 1, r.err);
  const j = JSON.parse(r.out);
  assert.equal(j.bigBonus, 0.135);
  const bonuses = [...new Set(j.overview.map((x) => x.teammateBonus))].sort((a, b) => a - b);
  assert.deepEqual(bonuses, [0, 0.09, 0.135, 0.15], '概要の行に X を足す（既定の3つは残す）');
  // I3・I8・I9 の行は通常 +13.5%。I9 の行がいちばん大きい
  const big = j.overview.find((x) => x.mode === 'normal' && near(x.teammateBonus, 0.135));
  const usual = j.overview.find((x) => x.mode === 'normal' && near(x.teammateBonus, 0.09));
  const byId = Object.fromEntries(j.invariants.items.map((x) => [x.id, x]));
  assert.equal(byId.I8.n, big.n);
  assert.equal(byId.I9.n, big.n);
  assert.equal(byId.I3.n, big.n);
  assert.ok(big.n > usual.n);
  assert.equal(byId.I3.result.value.p99.normal, big.finalOverall.p99);
  // チームメイトなしの行（I1・I2・I4・I10）は既定のまま
  const none = j.overview.find((x) => x.mode === 'normal' && x.teammateBonus === 0);
  assert.equal(byId.I1.result.value, none.draftRate);
});

test('--big-bonus なし：既定の行（+9%）で測る。表の見出しに参考の注はない', () => {
  const r = run(['--scale', '0.002', '--workers', '1']);
  assert.ok(r.code === 0 || r.code === 1, r.err);
  assert.ok(!r.out.includes('--big-bonus'));
  assert.ok(r.out.includes('〔通常 +9%〕'));
  const b = run(['--big-bonus', '0.15', '--scale', '0.002', '--workers', '1']);
  assert.ok(b.out.includes('参考の測定（--big-bonus）'));
  assert.ok(b.out.includes('〔通常 +15%〕'));
});

test('--big-bonus の誤り：範囲外・数でない・段階2以外は終了コード2', () => {
  for (const args of [['--big-bonus', '0.5'], ['--big-bonus', '-0.01'], ['--big-bonus', 'x'], ['--big-bonus'], ['--stage1', '--big-bonus', '0.1'], ['--overview', '--big-bonus', '0.1']]) {
    const r = run(args.concat(['--scale', '0.001', '--workers', '1']));
    assert.equal(r.code, 2, args.join(' ') + '\n' + r.out + r.err);
    assert.match(r.err, /--big-bonus/);
  }
});
