'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');

test('読み込み関数で Dopa 名前空間が取れる', () => {
  const Dopa = loadEngine();
  assert.equal(typeof Dopa, 'object');
  assert.notEqual(Dopa, null);
});

test('読み込むたびに独立した Dopa が返る', () => {
  const a = loadEngine();
  const b = loadEngine();
  assert.notEqual(a, b);
  a.marker = 1;
  assert.equal(b.marker, undefined);
});
