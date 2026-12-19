'use strict';
// T-102：スロットと成長（src/engine/slot.js）
// 企画書：スロットの役、ドパゾーン、成長型、天才型、難易度モード、特殊能力（〇〇の才・練習の鬼・伸びしろ無限・
//         ケガがち・波が大きい・伸び悩み）、手に入れ方。決定：D-017、D-018、D-022
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, assertNear, json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const R = Dopa.core.rng;
const S = Dopa.core.slot;
const A = Dopa.core.abilities;

const EPS = 1e-12;
const OUT = C.slot.outcomes;
const idx = (id) => OUT.findIndex((o) => o.id === id);
const I_DOUBLE = idx('double');
const I_TRIPLE = idx('triple');
const I_HR = idx('homeRun');

function entry(id) {
  return A.makeEntry(id, 'start', null, 0, null);
}

function makePlayer(over) {
  const kind = (over && over.kind) || 'batter';
  const stats = {};
  for (const s of C.player.stats[kind]) stats[s] = 20;
  return Object.assign(
    {
      id: 'ptest0001',
      name: 'テスト',
      kind,
      position: kind === 'pitcher' ? 'pitcher' : 'short',
      pitcherStyle: kind === 'pitcher' ? 'power' : null,
      growthType: 'normal',
      growthTypeRevealed: false,
      genius: false,
      initialStats: Object.assign({}, stats),
      stats,
      abilities: [],
    },
    over || {}
  );
}

function spinInput(over) {
  return Object.assign({ player: makePlayer(), mode: 'normal', stage: 'high', year: 1, zone: false, schoolMult: 1, teammateBonus: 0 }, over || {});
}

// 参照シミュレーション（tools/reference/balance_sim.py の table）をそのまま写したもの。特殊能力は含まない
function referenceTable(mode, genius, zone) {
  const M = C.modes[mode];
  const t = OUT.map((o, i) => {
    let m = 1;
    if (i >= I_TRIPLE) {
      m *= M.tripleOrBetterMult;
      if (genius) m *= C.genius[mode].tripleOrBetterMult;
      if (zone) m *= C.zone.tripleOrBetterMult;
    }
    return o.prob * m;
  });
  const s = t.reduce((a, b) => a + b, 0);
  return t.map((p) => p / s);
}

function probs(table) {
  return table.map((t) => t.prob);
}

test('役の確率：補正なしは企画書の表どおり（通常モード）', () => {
  const t = S.outcomeTable({ mode: 'normal', genius: false, zone: false, abilities: [] }, 'power');
  assert.deepEqual(json(t.map((x) => x.id)), json(OUT.map((o) => o.id)));
  for (let i = 0; i < OUT.length; i++) {
    assert.ok(Math.abs(t[i].prob - OUT[i].prob) < EPS, OUT[i].id);
    assert.equal(t[i].min, OUT[i].min);
    assert.equal(t[i].max, OUT[i].max);
  }
});

test('役の確率：モード・天才型・ゾーンの三塁打以上の倍率が参照シミュレーションと一致', () => {
  for (const mode of Object.keys(C.modes)) {
    for (const genius of [false, true]) {
      for (const zone of [false, true]) {
        const t = S.outcomeTable({ mode, genius, zone, abilities: [] }, 'power');
        const ref = referenceTable(mode, genius, zone);
        const sum = t.reduce((a, x) => a + x.prob, 0);
        assert.ok(Math.abs(sum - 1) < EPS, '合計は1');
        for (let i = 0; i < OUT.length; i++) {
          assert.ok(Math.abs(t[i].prob - ref[i]) < EPS, `${mode} 天才${genius} ゾーン${zone} ${OUT[i].id}`);
        }
      }
    }
  }
  // 例：超接待の天才型がゾーン中なら三塁打以上は 2.5 × 1.2 × 2.5 = 7.5 倍してから割り戻す
  const t = S.outcomeTable({ mode: 'veryEasy', genius: true, zone: true, abilities: [] }, 'power');
  const ratio = t[I_HR].prob / t[idx('grounder')].prob / (OUT[I_HR].prob / OUT[idx('grounder')].prob);
  assert.ok(Math.abs(ratio - 7.5) < 1e-9);
});

// 役どうしの比（割り戻しの影響を消す）。base は補正なしの表
function ratioTo(t, base, i, j) {
  return t[i].prob / t[j].prob / (base[i].prob / base[j].prob);
}

test('役の確率：〇〇の才はその能力のリールだけ二塁打以上が1.3倍', () => {
  const base = S.outcomeTable({ mode: 'normal', genius: false, zone: false, abilities: [] }, 'power');
  const ctx = { mode: 'normal', genius: false, zone: false, abilities: [entry('talent:power')] };
  const own = S.outcomeTable(ctx, 'power');
  const other = S.outcomeTable(ctx, 'speed');
  const g = idx('grounder');
  for (let i = I_DOUBLE; i < OUT.length; i++) {
    assert.ok(Math.abs(ratioTo(own, base, i, g) - C.abilities.talent.doubleOrBetterMult) < 1e-9, OUT[i].id);
  }
  assert.ok(Math.abs(ratioTo(own, base, idx('single'), g) - 1) < 1e-9, 'ヒットは変わらない');
  for (let i = 0; i < OUT.length; i++) assert.ok(Math.abs(other[i].prob - base[i].prob) < EPS, `ほかの能力 ${OUT[i].id}`);
  // 識別子の配列でも同じ
  const byId = S.outcomeTable({ mode: 'normal', genius: false, zone: false, abilities: ['talent:power'] }, 'power');
  assert.equal(JSON.stringify(json(byId)), JSON.stringify(json(own)));
});

test('役の確率：練習の鬼は空振りが半分（割り戻す）', () => {
  const base = S.outcomeTable({ mode: 'normal', genius: false, zone: false, abilities: [] }, 'power');
  const t = S.outcomeTable({ mode: 'normal', genius: false, zone: false, abilities: [entry('practiceDemon')] }, 'power');
  const g = idx('grounder');
  assert.ok(Math.abs(ratioTo(t, base, idx('miss'), g) - C.abilities.rare.practiceDemon.missMult) < 1e-9);
  for (let i = 2; i < OUT.length; i++) assert.ok(Math.abs(ratioTo(t, base, i, g) - 1) < 1e-9, OUT[i].id);
  assert.ok(t[idx('miss')].prob < base[idx('miss')].prob);
  assert.ok(Math.abs(t.reduce((a, x) => a + x.prob, 0) - 1) < EPS);
});

test('役の確率：波が大きいは空振り1.5倍・本塁打以上1.3倍（割り戻す）', () => {
  const base = S.outcomeTable({ mode: 'normal', genius: false, zone: false, abilities: [] }, 'power');
  const t = S.outcomeTable({ mode: 'normal', genius: false, zone: false, abilities: [entry('streaky')] }, 'power');
  const g = idx('grounder');
  const st = C.abilities.minus.streaky;
  assert.ok(Math.abs(ratioTo(t, base, idx('miss'), g) - st.missMult) < 1e-9);
  assert.ok(Math.abs(ratioTo(t, base, idx('triple'), g) - 1) < 1e-9, '三塁打は変わらない');
  assert.ok(Math.abs(ratioTo(t, base, I_HR, g) - st.homeRunOrBetterMult) < 1e-9);
  assert.ok(Math.abs(ratioTo(t, base, idx('grandSlam'), g) - st.homeRunOrBetterMult) < 1e-9);
  // 練習の鬼と両方なら空振りは 0.5 × 1.5
  const both = S.outcomeTable({ mode: 'normal', genius: false, zone: false, abilities: [entry('streaky'), entry('practiceDemon')] }, 'power');
  assert.ok(Math.abs(ratioTo(both, base, idx('miss'), g) - st.missMult * C.abilities.rare.practiceDemon.missMult) < 1e-9);
});

test('役の確率：補正はすべて掛け算で重なる（モード × 天才型 × ゾーン × 才）', () => {
  const base = S.outcomeTable({ mode: 'normal', genius: false, zone: false, abilities: [] }, 'power');
  const t = S.outcomeTable({ mode: 'easy', genius: true, zone: true, abilities: [entry('talent:power')] }, 'power');
  const g = idx('grounder');
  const triple = C.modes.easy.tripleOrBetterMult * C.genius.easy.tripleOrBetterMult * C.zone.tripleOrBetterMult;
  assert.ok(Math.abs(ratioTo(t, base, I_DOUBLE, g) - C.abilities.talent.doubleOrBetterMult) < 1e-9);
  assert.ok(Math.abs(ratioTo(t, base, I_TRIPLE, g) - C.abilities.talent.doubleOrBetterMult * triple) < 1e-9);
});

test('成長の倍率：成長型 × 時期（企画書の表）× 練習 × (1 + チームメイト) × モード', () => {
  for (const type of Object.keys(C.growthTypes)) {
    for (const stage of Object.keys(C.timeline.stages)) {
      for (const mode of Object.keys(C.modes)) {
        const { mult, multParts } = S.growthMult({ growthType: type, stage, abilities: [], mode, schoolMult: 1.4, teammateBonus: 0.09 });
        const period = C.timeline.growthPeriodOfStage[stage];
        assert.equal(multParts.growthType, C.growthTypes[type].mult[period]);
        assert.equal(multParts.school, 1.4);
        assert.ok(Math.abs(multParts.teammates - 1.09) < EPS);
        assert.equal(multParts.mode, C.modes[mode].growthMult);
        assert.ok(Math.abs(mult - multParts.growthType * 1.4 * 1.09 * C.modes[mode].growthMult) < EPS);
      }
    }
  }
  // 例：晩成の大学（1.25）・強豪レギュラー（1.4）・+9%・通常 → 1.9075
  const ex = S.growthMult({ growthType: 'late', stage: 'university', abilities: [], mode: 'normal', schoolMult: 1.4, teammateBonus: 0.09 });
  assert.ok(Math.abs(ex.mult - 1.25 * 1.4 * 1.09) < EPS);
});

test('成長の倍率：練習の倍率の省略は1、チームメイトは0〜上限に収める（M16：上限なしなら0以上。M15 の値なら15%）', () => {
  const a = S.growthMult({ growthType: 'normal', stage: 'high', abilities: [], mode: 'normal' });
  assert.equal(a.multParts.school, 1);
  assert.equal(a.multParts.teammates, 1);
  const b = S.growthMult({ growthType: 'normal', stage: 'high', abilities: [], mode: 'normal', teammateBonus: 0.5 });
  // M16（T-1601、D-184）：上限なし（null）なら切らない。M15 の値（0.15）の config なら 0.15 で切る
  assert.ok(Math.abs(b.multParts.teammates - 1.5) < EPS);
  const m15 = Dopa.createConfig({ teammates: { bonusCap: 0.15 } });
  const c = S.growthMult({ growthType: 'normal', stage: 'high', abilities: [], mode: 'normal', teammateBonus: 0.5 }, m15);
  assert.ok(Math.abs(c.multParts.teammates - 1.15) < EPS);
  const d = S.growthMult({ growthType: 'normal', stage: 'high', abilities: [], mode: 'normal', teammateBonus: -0.2 });
  assert.equal(d.multParts.teammates, 1);
  assert.throws(() => S.growthMult({ growthType: 'normal', stage: 'nursery', abilities: [], mode: 'normal' }));
});

test('成長の倍率：伸び悩みは大学と社会人（高卒・大卒）だけ成長型の倍率から0.1引く（D-020）', () => {
  const pl = C.abilities.minus.plateau;
  for (const stage of Object.keys(C.timeline.stages)) {
    const plain = S.growthMult({ growthType: 'late', stage, abilities: [], mode: 'normal' });
    const with_ = S.growthMult({ growthType: 'late', stage, abilities: [entry('plateau')], mode: 'normal' });
    const expected = pl.fromStages.includes(stage) ? plain.multParts.growthType + pl.growthMultDelta : plain.multParts.growthType;
    assert.ok(Math.abs(with_.multParts.growthType - expected) < EPS, stage);
  }
  assert.deepEqual(json(pl.fromStages), ['university', 'workHigh', 'workUniv']);
});

test('伸びの適用：80以上は半分（80ちょうども、D-018）、伸びしろ無限は例外', () => {
  const half = C.slot.highStatGainMult;
  const a = S.applyGain(79.99, 4, { mode: 'normal', limitless: false });
  assert.equal(a.halved, false);
  assert.ok(Math.abs(a.after - 83.99) < 1e-9);
  const b = S.applyGain(80, 4, { mode: 'normal', limitless: false });
  assert.equal(b.halved, true);
  assert.equal(b.gain, 4 * half);
  assert.equal(b.after, 80 + 4 * half);
  const c = S.applyGain(85.5, 3.3, { mode: 'normal', limitless: true });
  assert.equal(c.halved, false);
  assert.ok(Math.abs(c.after - 88.8) < 1e-9);
  const z = S.applyGain(90, 0, { mode: 'normal', limitless: false });
  assert.equal(z.halved, false, '伸びが0なら半減の印は付けない');
  assert.equal(z.gain, 0);
});

test('伸びの適用：モードの上限（100・85・75）で切り、capped を付ける', () => {
  for (const mode of Object.keys(C.modes)) {
    const cap = C.modes[mode].statCap;
    const r = S.applyGain(cap - 1, 7, { mode, limitless: true });
    assert.equal(r.after, cap, mode);
    assert.equal(r.gain, 1);
    assert.equal(r.capped, true);
    const ok = S.applyGain(cap - 10, 7, { mode, limitless: true });
    assert.equal(ok.capped, false);
    const at = S.applyGain(cap, 2, { mode, limitless: true });
    assert.equal(at.after, cap);
    assert.equal(at.gain, 0);
    assert.equal(at.capped, true);
  }
  // 半減してから上限：通常で 99 に 4 → 半分の2 → 100 で切る（1）
  const r = S.applyGain(99, 4, { mode: 'normal', limitless: false });
  assert.equal(r.halved, true);
  assert.equal(r.capped, true);
  assert.equal(r.after, 100);
  assert.equal(r.gain, 1);
});

test('スピン：spin イベントの形（docs/api.md 8節）と、伸びの計算', () => {
  for (const kind of ['batter', 'pitcher']) {
    const input = spinInput({ player: makePlayer({ kind }), schoolMult: 1.1, teammateBonus: 0.06, mode: 'easy', zone: true });
    const res = S.spin(input, R.create(8));
    const ev = res.events[0];
    assert.equal(ev.type, 'spin');
    assert.equal(ev.reels.length, C.slot.reels[kind]);
    assert.deepEqual(json(ev.reels.map((x) => x.stat)), [...C.player.stats[kind]]);
    assert.equal(ev.injured, false);
    assert.equal(ev.zone, true);
    assert.deepEqual(Object.keys(ev.multParts), ['growthType', 'school', 'teammates', 'mode']);
    const p = ev.multParts;
    assert.ok(Math.abs(ev.mult - p.growthType * p.school * p.teammates * p.mode) < EPS);
    for (const reel of ev.reels) {
      assert.deepEqual(Object.keys(reel), ['stat', 'outcome', 'roll', 'gain', 'before', 'after', 'halved', 'capped']);
      const o = OUT[idx(reel.outcome)];
      assert.ok(Number.isInteger(reel.roll) && reel.roll >= o.min && reel.roll <= o.max, `${reel.outcome} ${reel.roll}`);
      assert.ok(Math.abs(reel.gain - reel.roll * ev.mult) < 1e-9, '半減・上限がなければ 伸び = 役の伸び × 倍率');
      assert.ok(Math.abs(reel.after - reel.before - reel.gain) < 1e-9);
      assert.equal(res.player.stats[reel.stat], reel.after);
    }
    assert.equal(JSON.stringify(json(res)), JSON.stringify(res), 'JSON にできる');
  }
});

test('スピン：同じ乱数なら同じ結果、入力の選手と乱数を書き換えない（純粋）', () => {
  const input = spinInput({ player: makePlayer({ abilities: [entry('streaky')] }) });
  const rng = R.create(123);
  const inBefore = JSON.stringify(input);
  const rngBefore = JSON.stringify(rng);
  const a = S.spin(input, rng);
  const b = S.spin(input, rng);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(JSON.stringify(input), inBefore);
  assert.equal(JSON.stringify(rng), rngBefore);
  assert.notEqual(a.player, input.player);
  // 能力は小数のまま（D-022）：倍率1.1なら小数の伸びが出る
  const c = S.spin(spinInput({ schoolMult: 1.1 }), R.create(5));
  assert.ok(c.events[0].reels.some((r) => r.roll > 0 && !Number.isInteger(r.after)), '小数の能力がある');
});

// 多数回のスピンで役を数える（能力は低いまま、半減と上限にかからないよう毎回 makePlayer から）
function countOutcomes(input, n, seed, config) {
  let rng = R.create(seed);
  const counts = new Array(OUT.length).fill(0);
  let reels = 0;
  let rollSum = 0;
  const rollCounts = {};
  for (let i = 0; i < n; i++) {
    const res = S.spin(input, rng, config);
    rng = res.rng;
    for (const reel of res.events[0].reels) {
      const k = idx(reel.outcome);
      counts[k]++;
      reels++;
      rollSum += reel.roll;
      rollCounts[reel.outcome + ':' + reel.roll] = (rollCounts[reel.outcome + ':' + reel.roll] || 0) + 1;
    }
  }
  return { counts, reels, rollSum, rollCounts };
}

test('スピン：役の出る割合が確率表どおり（通常、補正なし）、伸びの値は範囲内で均等', () => {
  const input = spinInput();
  const { counts, reels, rollSum, rollCounts } = countOutcomes(input, 20000, 1);
  for (let i = 0; i < OUT.length; i++) assertRate(counts[i], reels, OUT[i].prob, `役 ${OUT[i].id}`);
  // 1リールの役の伸びの期待値 = Σ 確率 × (min + max) / 2
  const expected = OUT.reduce((a, o) => a + (o.prob * (o.min + o.max)) / 2, 0);
  assertNear(rollSum / reels, expected, 0.03, '役の伸びの平均');
  for (const o of OUT) {
    const total = counts[idx(o.id)];
    for (let v = o.min; v <= o.max; v++) {
      if (total < 200) continue;
      assertRate(rollCounts[o.id + ':' + v] || 0, total, 1 / (o.max - o.min + 1), `${o.id} の値 ${v}`);
    }
  }
});

test('スピン：超接待・天才型・ゾーン中の役の割合が確率表どおり（ゾーンの年の保証なしの config。保証は m16-t1601）', () => {
  const input = spinInput({ mode: 'veryEasy', zone: true, player: makePlayer({ genius: true }) });
  const t = probs(S.outcomeTable({ mode: 'veryEasy', genius: true, zone: true, abilities: [] }, 'power'));
  // M16（T-1601、Q3）：保証で置き換えたリールは確率表どおりにならないので、保証なし（M15 の値）で数える
  const { counts, reels } = countOutcomes(input, 15000, 2, Dopa.createConfig({ zone: { guaranteeTripleOrBetter: false } }));
  for (let i = 0; i < OUT.length; i++) assertRate(counts[i], reels, t[i], `役 ${OUT[i].id}`);
});

test('スピン：才と練習の鬼を持つと、そのリールの役の割合が変わる', () => {
  const player = makePlayer({ abilities: [entry('talent:power'), entry('practiceDemon')] });
  const input = spinInput({ player });
  let rng = R.create(3);
  const n = 30000;
  const per = { power: new Array(OUT.length).fill(0), speed: new Array(OUT.length).fill(0) };
  for (let i = 0; i < n; i++) {
    const res = S.spin(input, rng);
    rng = res.rng;
    for (const reel of res.events[0].reels) if (per[reel.stat]) per[reel.stat][idx(reel.outcome)]++;
  }
  const ctx = { mode: 'normal', genius: false, zone: false, abilities: player.abilities };
  for (const stat of ['power', 'speed']) {
    const t = probs(S.outcomeTable(ctx, stat));
    for (let i = 0; i < OUT.length; i++) assertRate(per[stat][i], n, t[i], `${stat} の ${OUT[i].id}`);
  }
});

test('スピン：チームメイトの成長ボーナスはスロットの伸びに (1 + 合計) でかかる（D-017）', () => {
  const a = S.spin(spinInput({ teammateBonus: 0 }), R.create(9));
  const b = S.spin(spinInput({ teammateBonus: 0.09 }), R.create(9));
  const ra = a.events[0].reels;
  const rb = b.events[0].reels;
  for (let i = 0; i < ra.length; i++) {
    assert.equal(ra[i].outcome, rb[i].outcome, '役は変わらない');
    assert.equal(ra[i].roll, rb[i].roll);
    assert.ok(Math.abs(rb[i].gain - ra[i].gain * 1.09) < 1e-9);
  }
  assert.ok(Math.abs(b.events[0].multParts.teammates - 1.09) < EPS);
});

test('スピン：80以上の能力は伸びが半分、伸びしろ無限なら半分にならない、モードの上限で止まる', () => {
  const high = makePlayer();
  for (const s of C.player.stats.batter) high.stats[s] = 80;
  let rng = R.create(4);
  let halvedSeen = 0;
  for (let i = 0; i < 200; i++) {
    const res = S.spin(spinInput({ player: high }), rng);
    rng = res.rng;
    for (const reel of res.events[0].reels) {
      if (reel.roll > 0) {
        assert.equal(reel.halved, true);
        assert.ok(Math.abs(reel.gain - reel.roll * res.events[0].mult * C.slot.highStatGainMult) < 1e-9);
        halvedSeen++;
      }
    }
  }
  assert.ok(halvedSeen > 0);
  const lim = makePlayer({ stats: Object.assign({}, high.stats), abilities: [entry('limitless')] });
  const res = S.spin(spinInput({ player: lim }), R.create(4));
  for (const reel of res.events[0].reels) {
    assert.equal(reel.halved, false);
    assert.ok(Math.abs(reel.gain - reel.roll * res.events[0].mult) < 1e-9);
  }
  // 超接待：上限75を超えない
  const near = makePlayer();
  for (const s of C.player.stats.batter) near.stats[s] = 74.5;
  rng = R.create(6);
  let p = near;
  for (let i = 0; i < 30; i++) {
    const r = S.spin(spinInput({ player: p, mode: 'veryEasy' }), rng);
    rng = r.rng;
    p = r.player;
    for (const s of C.player.stats.batter) assert.ok(p.stats[s] <= C.modes.veryEasy.statCap);
  }
  assert.ok(C.player.stats.batter.every((s) => p.stats[s] === C.modes.veryEasy.statCap));
});

test('スピン：ケガがちは毎年5%で全リールが空振り（持っていなければ起きない）', () => {
  const n = 20000;
  let rng = R.create(10);
  let injured = 0;
  const input = spinInput({ player: makePlayer({ abilities: [entry('injuryProne')] }) });
  for (let i = 0; i < n; i++) {
    const res = S.spin(input, rng);
    rng = res.rng;
    const ev = res.events[0];
    if (ev.injured) {
      injured++;
      for (const reel of ev.reels) {
        assert.equal(reel.outcome, 'miss');
        assert.equal(reel.roll, 0);
        assert.equal(reel.gain, 0);
        assert.equal(reel.after, reel.before);
      }
      assert.equal(res.events.length, 1, 'ケガの年は才も得ない');
    }
  }
  assertRate(injured, n, C.abilities.minus.injuryProne.yearlyProb, 'ケガの年');
  rng = R.create(11);
  for (let i = 0; i < 3000; i++) {
    const res = S.spin(spinInput(), rng);
    rng = res.rng;
    assert.equal(res.events[0].injured, false);
  }
});

test('スピン：本塁打以上のリールは20%でその能力の才を得る（abilityGained）', () => {
  // ゾーン・超接待・天才型で本塁打以上を出やすくして数える
  const input = spinInput({ mode: 'veryEasy', zone: true, stage: 'junior', year: 2, player: makePlayer({ genius: true }) });
  let rng = R.create(12);
  let chances = 0;
  let gained = 0;
  for (let i = 0; i < 20000; i++) {
    const res = S.spin(input, rng);
    rng = res.rng;
    const hrStats = res.events[0].reels.filter((x) => idx(x.outcome) >= I_HR).map((x) => x.stat);
    chances += hrStats.length;
    const gains = res.events.filter((e) => e.type === 'abilityGained');
    gained += gains.length;
    for (const e of gains) {
      assert.equal(e.source, 'homeRun');
      assert.equal(e.from, null);
      assert.equal(e.ability.kind, 'talent');
      assert.equal(e.ability.source, 'homeRun');
      assert.equal(e.ability.stage, 'junior');
      assert.equal(e.ability.year, 2);
      assert.ok(hrStats.includes(A.talentStat(e.ability.id)), '本塁打以上が出たリールの才');
      assert.ok(res.player.abilities.some((a) => a.id === e.ability.id));
    }
    assert.equal(res.player.abilities.length, gains.length, '入力の選手は才を持っていない');
  }
  assert.ok(chances > 2000, `本塁打以上の回数 ${chances}`);
  assertRate(gained, chances, C.acquisition.homeRunTalentProb, '才を得る割合');
});

test('スピン：才を5つ持っていれば abilityMissed（上限5の config。M16 の既定は上限なし）、同じ才を持っていれば何も起きない', () => {
  // M16（T-1601、Q4・D-186）：上限5は M15 の値の config で確かめる（上限なしは m16-t1601.test.js）
  const C5 = Dopa.createConfig({ abilities: { maxCount: 5 } });
  const five = ['talent:contact', 'talent:speed', 'talent:arm', 'talent:defense', 'talent:eye'].map(entry);
  const input = spinInput({ mode: 'veryEasy', zone: true, player: makePlayer({ genius: true, abilities: five }) });
  let rng = R.create(13);
  let missed = 0;
  for (let i = 0; i < 20000; i++) {
    const res = S.spin(input, rng, C5);
    rng = res.rng;
    assert.equal(res.player.abilities.length, C5.abilities.maxCount);
    assert.equal(res.events.filter((e) => e.type === 'abilityGained').length, 0);
    for (const e of res.events.filter((x) => x.type === 'abilityMissed')) {
      assert.equal(e.abilityId, 'talent:power', '持っていない才（パワー）だけが missed になる');
      assert.equal(e.source, 'homeRun');
      assert.equal(e.reason, 'full');
      missed++;
    }
  }
  assert.ok(missed > 0);
});

test('スピン：通常モードの1リールの伸びの平均が、参照シミュレーションの式と一致する', () => {
  // 参照の gain(t) × mult。高校・普通型・普通高のレギュラー（1.1）・+9%
  const mult = C.growthTypes.normal.mult.high * 1.1 * 1.09 * C.modes.normal.growthMult;
  const ref = referenceTable('normal', false, false);
  const expected = OUT.reduce((a, o, i) => a + (ref[i] * (o.min + o.max)) / 2, 0) * mult;
  let rng = R.create(14);
  let sum = 0;
  let k = 0;
  const input = spinInput({ schoolMult: 1.1, teammateBonus: 0.09 });
  for (let i = 0; i < 20000; i++) {
    const res = S.spin(input, rng);
    rng = res.rng;
    for (const reel of res.events[0].reels) {
      sum += reel.gain;
      k++;
    }
  }
  assertNear(sum / k, expected, 0.04, '1リールの伸びの平均');
});
