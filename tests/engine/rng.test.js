'use strict';
// T-101：シード付き乱数（src/engine/rng.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const R = Dopa.core.rng;

function draw(state, n) {
  const r = R.stream(state);
  const out = [];
  for (let i = 0; i < n; i++) out.push(r.u32());
  return { out, state: r.state() };
}

test('乱数：同じシードなら同じ並び、違うシードなら違う並び', () => {
  const a = draw(R.create(12345), 50).out;
  const b = draw(R.create(12345), 50).out;
  const c = draw(R.create(12346), 50).out;
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('乱数：状態は JSON にできる4つの 32bit 符号なし整数', () => {
  for (const seed of [0, 1, 42, 4294967295, -1, 2 ** 40 + 7, 3.9]) {
    const s = R.create(seed);
    assert.equal(R.isState(s), true, String(seed));
    assert.deepEqual(Object.keys(s).sort(), ['a', 'b', 'c', 'd']);
    assert.equal(JSON.stringify(json(s)), JSON.stringify(s));
  }
});

test('乱数：シードは >>> 0 で直す（-1 と 4294967295 は同じ、小数は切り捨て）', () => {
  assert.deepEqual(json(R.create(-1)), json(R.create(4294967295)));
  assert.deepEqual(json(R.create(2 ** 32 + 5)), json(R.create(5)));
  assert.deepEqual(json(R.create(3.9)), json(R.create(3)));
  assert.equal(R.normalizeSeed(-1), 4294967295);
  assert.throws(() => R.create(NaN));
});

test('乱数：JSON で写した状態から続きを引いても同じ並びになる', () => {
  const first = draw(R.create(7), 10);
  const copied = JSON.parse(JSON.stringify(first.state));
  const contA = draw(first.state, 20).out;
  const contB = draw(copied, 20).out;
  assert.deepEqual(contA, contB);
  // 通しで30個引いたものの後ろ20個とも一致する
  assert.deepEqual(draw(R.create(7), 30).out.slice(10), contA);
});

test('乱数：stream は渡した状態を書き換えない（純粋）', () => {
  const s = R.create(99);
  const before = JSON.stringify(s);
  const r = R.stream(s);
  for (let i = 0; i < 100; i++) r.float();
  assert.equal(JSON.stringify(s), before);
  const f = R.float(s);
  assert.equal(JSON.stringify(s), before);
  assert.ok(f.value >= 0 && f.value < 1);
  assert.notEqual(JSON.stringify(f.rng), before);
});

test('乱数：形の正しくない状態は受け付けない', () => {
  assert.throws(() => R.stream(null));
  assert.throws(() => R.stream({ a: 1, b: 2, c: 3 }));
  assert.throws(() => R.stream({ a: -1, b: 2, c: 3, d: 4 }));
  assert.throws(() => R.stream({ a: 1.5, b: 2, c: 3, d: 4 }));
  assert.throws(() => R.stream({ a: 0, b: 0, c: 0, d: 0 }));
});

test('乱数：float は 0 以上 1 未満で、10区間にほぼ均等', () => {
  const n = 100000;
  const bins = new Array(10).fill(0);
  const r = R.stream(R.create(2024));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x = r.float();
    assert.ok(x >= 0 && x < 1);
    bins[Math.floor(x * 10)]++;
    sum += x;
  }
  for (let i = 0; i < 10; i++) assertRate(bins[i], n, 0.1, `区間${i}`);
  assert.ok(Math.abs(sum / n - 0.5) < 0.005);
});

test('乱数：int は両端を含む整数で、各値がほぼ均等', () => {
  const n = 60000;
  const counts = {};
  const r = R.stream(R.create(5));
  for (let i = 0; i < n; i++) {
    const v = r.int(5, 25);
    assert.ok(Number.isInteger(v) && v >= 5 && v <= 25);
    counts[v] = (counts[v] || 0) + 1;
  }
  for (let v = 5; v <= 25; v++) assertRate(counts[v] || 0, n, 1 / 21, `値${v}`);
  assert.throws(() => r.int(3, 2));
  assert.equal(r.int(4, 4), 4);
});

test('乱数：chance と weightedIndex の割合が確率どおり', () => {
  const n = 50000;
  const r = R.stream(R.create(77));
  let hits = 0;
  for (let i = 0; i < n; i++) if (r.chance(0.3)) hits++;
  assertRate(hits, n, 0.3, 'chance(0.3)');

  const w = [0.2, 0, 0.5, 0.3];
  const c = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) c[r.weightedIndex(w)]++;
  assert.equal(c[1], 0, '重み0は選ばれない');
  assertRate(c[0], n, 0.2, '重み0.2');
  assertRate(c[2], n, 0.5, '重み0.5');
  assertRate(c[3], n, 0.3, '重み0.3');
  // 合計が1でなくても割り戻す
  const c2 = [0, 0];
  for (let i = 0; i < n; i++) c2[r.weightedIndex([3, 1])]++;
  assertRate(c2[0], n, 0.75, '重み3:1');
  assert.throws(() => r.weightedIndex([0, 0]));
  assert.throws(() => r.weightedIndex([1, -1]));
});

test('乱数：pick は配列から等確率で選ぶ', () => {
  const n = 40000;
  const list = ['x', 'y', 'z', 'w'];
  const c = {};
  const r = R.stream(R.create(3));
  for (let i = 0; i < n; i++) {
    const v = r.pick(list);
    c[v] = (c[v] || 0) + 1;
  }
  for (const k of list) assertRate(c[k], n, 0.25, k);
  assert.throws(() => r.pick([]));
});
