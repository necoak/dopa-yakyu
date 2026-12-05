'use strict';
// 分布のテスト用の小さな道具。
// 乱数はシード付きなので結果は毎回同じだが、許容幅は二項分布の標準誤差の何倍かで決め、
// シードを変えてもまず落ちない幅にしておく（SIGMA 倍）。
const assert = require('node:assert/strict');

const SIGMA = 5;

// n 回中 count 回の割合が p から SIGMA 標準誤差以内か
function assertRate(count, n, p, label) {
  const rate = count / n;
  const se = Math.sqrt((p * (1 - p)) / n);
  const tol = SIGMA * se + 1e-12;
  assert.ok(Math.abs(rate - p) <= tol, `${label}: ${rate.toFixed(5)}（期待 ${p.toFixed(5)}、許容 ±${tol.toFixed(5)}、n=${n}）`);
}

// 平均が期待値から tol 以内か
function assertNear(actual, expected, tol, label) {
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual}（期待 ${expected}、許容 ±${tol}）`);
}

const json = (v) => JSON.parse(JSON.stringify(v));

module.exports = { SIGMA, assertRate, assertNear, json };
