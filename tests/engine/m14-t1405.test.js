'use strict';
// T-1405（M14 の X4・X5 の調整。D-152・D-157。docs/api.md 18.9・18.10）
// - config：接待・超接待の能力の上限を100に（キーは残す）。成長の補正と接待の指名ラインの補正を調整した値。
//   参照モードは M13 までの値のまま（D-149 (1)）
// - 接待・超接待の通しプレイで能力が85・75で止まらず、100を超えない（突破しない）
// - sim：SimReport.extra.breakthrough.byStage（段階ごとの突破の回数と能力の数。D-157 (4)）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const json = (v) => JSON.parse(JSON.stringify(v));
const deq = (a, b, m) => assert.deepStrictEqual(json(a), json(b), m);
const STAGES = Object.keys(C.timeline.stages);
// 段の条件をなくした config（突破が起きやすい。集計の検査用）
const ANY_TIER = Dopa.createConfig({ breakthrough: { minTier: Object.fromEntries(STAGES.map((s) => [s, 0])) } });

// T-1503（M15 の調整、D-173 (2)(3)）：成長の補正を 0.87・0.70 → 0.85・0.65、接待の指名ラインの補正を −8 → −10
// T-1603（M16 の調整、D-188 (3)）：成長の補正を 0.85・0.65 → 0.86・0.66
test('config（T-1405・T-1503・T-1603）：上限は全モード100、成長の補正 1.0・0.86・0.66、指名ラインの補正 0・−10・−18、超接待の天才型はそのまま', () => {
  deq(Object.keys(C.modes).map((m) => C.modes[m].statCap), [100, 100, 100]);
  deq(Object.keys(C.modes).map((m) => C.modes[m].growthMult), [1.0, 0.86, 0.66]);
  deq(Object.keys(C.modes).map((m) => C.modes[m].draftLineShift), [0, -10, -18]);
  // 調整で動かしていない値
  deq(Object.keys(C.modes).map((m) => [C.modes[m].tripleOrBetterMult, C.modes[m].zoneEnterProb]), [[1.0, 0.12], [1.6, 0.2], [2.5, 0.3]]);
  deq(C.genius.veryEasy, { prob: 0.2, initialBonus: 5, tripleOrBetterMult: 1.2, startingRareCount: 1 });
  deq(C.breakthrough.minTier, { elementary: 3, junior: 3, high: 3, university: 3, workHigh: 3, workUniv: 3 }, 'minTier は全段階3のまま（D-157 (2)）');
  // 目安：接待・超接待は通常よりやや弱い（成長の補正は通常より小さく、超接待が接待より小さい）
  assert.ok(C.modes.veryEasy.growthMult < C.modes.easy.growthMult && C.modes.easy.growthMult < C.modes.normal.growthMult);
});

test('configPatches.reference（T-1405）：参照モードは M13 までの値（上限85・75、補正0.8・0.65、指名ライン−10・−16、突破なし）', () => {
  const R = Dopa.createConfig(Dopa.configPatches.reference);
  deq([R.modes.easy.statCap, R.modes.easy.growthMult, R.modes.easy.draftLineShift], [85, 0.8, -10]);
  deq([R.modes.veryEasy.statCap, R.modes.veryEasy.growthMult, R.modes.veryEasy.draftLineShift], [75, 0.65, -16]);
  deq(R.breakthrough.modes, []);
});

// newGame から自動プレイで最後まで（接待・超接待）
function playAll(seed, mode, bonus) {
  const opts = { mode, policy: 'smart', teammateBonus: bonus };
  let state = E.newGame({ seed, now: 0, teammateBonus: bonus }).state;
  const events = [];
  for (let k = 0; state.phase !== 'result'; k++) {
    if (k > 500) throw new Error('終わらない: seed ' + seed);
    const r = E.step(state, Dopa.sim.autoAction(state, opts));
    for (const e of r.events) events.push(e);
    state = r.state;
  }
  return { state, events };
}

test('通しプレイ（T-1405）：接待・超接待の能力は85・75を超えて伸びうるが、100を超えず、突破しない', () => {
  const maxBy = { easy: 0, veryEasy: 0 };
  for (const mode of ['easy', 'veryEasy']) {
    for (let seed = 1; seed <= 200; seed++) {
      const { state, events } = playAll(61000 + seed, mode, 0.15);
      assert.ok(!events.some((e) => e.type === 'breakthrough'), mode + ' は突破しない');
      deq(state.player.breakthroughs, []);
      for (const k of C.player.stats[state.player.kind]) {
        const v = state.player.stats[k];
        assert.ok(v >= 0 && v <= 100, mode + ' ' + k + ' ' + v);
        assert.equal(E.statCapOf(state.player, k, mode), 100);
        if (v > maxBy[mode]) maxBy[mode] = v;
      }
    }
  }
  assert.ok(maxBy.easy > 85, '接待で85を超えた能力がある（' + maxBy.easy + '）');
  assert.ok(maxBy.veryEasy > 75, '超接待で75を超えた能力がある（' + maxBy.veryEasy + '）');
});

test('sim（T-1405、D-157 (4)）：extra.breakthrough.byStage は段階ごとの突破のイベントの数と能力の数。合計は選手の突破した能力の数と合う', () => {
  const n = 300;
  const r = Dopa.sim.run({ n, seed: 41000, mode: 'normal', teammateBonus: 0.15 }, ANY_TIER);
  const bt = r.extra.breakthrough;
  deq(Object.keys(bt.byStage), STAGES, '段階は timeline.stages の順');
  let events = 0;
  let stats = 0;
  for (const st of STAGES) {
    const x = bt.byStage[st];
    assert.ok(Number.isInteger(x.events) && Number.isInteger(x.stats) && x.events >= 0 && x.stats >= x.events, st);
    events += x.events;
    stats += x.stats;
  }
  assert.ok(events > 0, '段の条件をなくすと突破する');
  // 突破した能力の数の合計（byCount から）と、段階ごとの能力の数の合計が同じ
  const total = bt.byCount.reduce((a, c, k) => a + c * k, 0);
  assert.equal(stats, total);
  assert.ok(events <= stats);

  // 1人ずつ回した結果の YearRecord から数えた値と同じ
  const want = {};
  for (const st of STAGES) want[st] = { events: 0, stats: 0 };
  for (let i = 0; i < n; i++) {
    const s = Dopa.sim.playOne({ seed: 41000 + i, mode: 'normal', teammateBonus: 0.15 }, ANY_TIER).state;
    for (const rec of s.career.stages) {
      for (const y of rec.years) {
        if (!y.breakthrough || y.breakthrough.length === 0) continue;
        want[rec.stage].events++;
        want[rec.stage].stats += y.breakthrough.length;
      }
    }
  }
  deq(bt.byStage, want);

  // 突破の起きないモードはすべて0
  const e = Dopa.sim.run({ n: 100, seed: 41000, mode: 'easy', teammateBonus: 0.15 }, ANY_TIER).extra.breakthrough;
  for (const st of STAGES) deq(e.byStage[st], { events: 0, stats: 0 }, st);
});
