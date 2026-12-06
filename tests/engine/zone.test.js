'use strict';
// T-102：ドパゾーン（src/engine/zone.js）
// 企画書：ドパゾーン（入る確率はモード別、翌年50%で続く、最長3年）、ゾーン体質（入る確率2倍）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const R = Dopa.core.rng;
const Z = Dopa.core.zone;

function rate(input, n, seed) {
  let rng = R.create(seed);
  const statuses = {};
  for (let i = 0; i < n; i++) {
    const res = Z.yearStart(input, rng);
    rng = res.rng;
    const k = res.event ? res.event.status : 'none';
    statuses[k] = (statuses[k] || 0) + 1;
  }
  return statuses;
}

test('ゾーン：入る確率はモード別（12%・20%・30%）', () => {
  const n = 30000;
  for (const mode of Object.keys(C.modes)) {
    const s = rate({ zoneYears: 0, mode, abilities: [] }, n, 1 + mode.length);
    assertRate(s.enter || 0, n, C.modes[mode].zoneEnterProb, `${mode} の突入`);
    assert.equal(s.continue || 0, 0);
    assert.equal(s.end || 0, 0);
  }
});

test('ゾーン：ゾーン体質なら入る確率が2倍', () => {
  const n = 30000;
  for (const mode of Object.keys(C.modes)) {
    const abilities = [{ id: 'zoneBody', kind: 'rare', source: 'start', from: null, stage: null, year: 0 }];
    const p = C.modes[mode].zoneEnterProb * C.abilities.rare.zoneBody.zoneEnterMult;
    assert.ok(Math.abs(Z.enterProb(mode, abilities) - p) < 1e-12);
    assert.ok(Math.abs(Z.enterProb(mode, ['zoneBody']) - p) < 1e-12, '識別子の配列でもよい');
    const s = rate({ zoneYears: 0, mode, abilities }, n, 7 + mode.length);
    assertRate(s.enter || 0, n, p, `${mode} ゾーン体質の突入`);
  }
});

test('ゾーン：ゾーン中は翌年50%で続き、3年目のあとは必ず終わる', () => {
  const n = 30000;
  for (const years of [1, 2]) {
    const s = rate({ zoneYears: years, mode: 'veryEasy', abilities: ['zoneBody'] }, n, 20 + years);
    assertRate(s.continue || 0, n, C.zone.continueProb, `${years}年目からの継続`);
    assert.equal((s.continue || 0) + (s.end || 0), n, 'ゾーン中は入り直しの判定をしない');
  }
  const s3 = rate({ zoneYears: C.zone.maxYears, mode: 'normal', abilities: [] }, 2000, 30);
  assert.equal(s3.end, 2000);
});

test('ゾーン：イベントの形（enter・continue・end）', () => {
  let rng = R.create(1);
  const seen = {};
  let years = 0;
  for (let i = 0; i < 2000; i++) {
    const res = Z.yearStart({ zoneYears: years, mode: 'veryEasy', abilities: [] }, rng);
    rng = res.rng;
    assert.ok(res.zoneYears >= 0 && res.zoneYears <= C.zone.maxYears, '最長3年');
    if (res.event) {
      const e = json(res.event);
      seen[e.status] = true;
      assert.deepEqual(Object.keys(e), ['type', 'status', 'years', 'cause']);
      assert.equal(e.type, 'zone');
      assert.equal(e.years, res.zoneYears);
      if (e.status === 'enter') {
        assert.equal(years, 0);
        assert.equal(e.years, 1);
        assert.equal(e.cause, 'roll');
      } else {
        assert.ok(years > 0);
        assert.equal(e.cause, null);
        if (e.status === 'continue') assert.equal(e.years, years + 1);
        else assert.equal(e.years, 0);
      }
    } else {
      assert.equal(years, 0, '出入りがないのはゾーン外のままのときだけ');
      assert.equal(res.zoneYears, 0);
    }
    years = res.zoneYears;
  }
  assert.deepEqual(Object.keys(seen).sort(), ['continue', 'end', 'enter']);
});

test('ゾーン：同じ乱数なら同じ結果、乱数を書き換えない', () => {
  const rng = R.create(5);
  const before = JSON.stringify(rng);
  const a = Z.yearStart({ zoneYears: 1, mode: 'normal', abilities: [] }, rng);
  const b = Z.yearStart({ zoneYears: 1, mode: 'normal', abilities: [] }, rng);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(JSON.stringify(rng), before);
});

test('ゾーン：連続の年数の分布が、続く確率50%・最長3年の式と一致する', () => {
  // ゾーンに入ってから終わるまでの年数：1年 50%、2年 25%、3年 25%
  let rng = R.create(77);
  const lengths = { 1: 0, 2: 0, 3: 0 };
  let total = 0;
  for (let i = 0; i < 20000; i++) {
    let years = 1;
    for (;;) {
      const res = Z.yearStart({ zoneYears: years, mode: 'normal', abilities: [] }, rng);
      rng = res.rng;
      if (res.zoneYears === 0) break;
      years = res.zoneYears;
    }
    lengths[years]++;
    total++;
  }
  const p = C.zone.continueProb;
  assertRate(lengths[1], total, 1 - p, '1年で終わる');
  assertRate(lengths[2], total, p * (1 - p), '2年で終わる');
  assertRate(lengths[3], total, p * p, '3年続く');
});

test('ゾーン：貧乏校の大当たり年は、ゾーン外なら入る（cause: jackpot）', () => {
  const a = Z.enterByJackpot(0);
  assert.equal(a.zoneYears, 1);
  assert.equal(JSON.stringify(a.event), JSON.stringify({ type: 'zone', status: 'enter', years: 1, cause: 'jackpot' }));
  const b = Z.enterByJackpot(2);
  assert.equal(b.zoneYears, 2);
  assert.equal(b.event, null);
});
