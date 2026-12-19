'use strict';
// T-1601（M16 の Q1〜Q4 のエンジン。D-181〜D-189。docs/api.md 20節）
// - 上限なし（null）の読み方（D-188 (1)）：teammates.bonusCap・abilities.maxCount・player.reroll.max を直接読むのは補助関数
//   （core.teammates.bonusLimit・clampBonus・bonusRangeMax、core.abilities.isFull・lengthLimit、core.game.rerollInfo）だけ
// - Q1：引き直しを何回でも（pending の rerolls・canReroll、playerRerolled の left が null）
// - Q2：成長ボーナスの上限なし（SS +6%、Dopa.engine.teammateBonusMax、大会に +36% が効く）
// - Q3：ドパゾーンの年の保証（core.slot.spin。候補・乱数の順・置き換え・才の抽選の順、spin の zoneBoost）
// - Q4：特殊能力の持てる数の上限なし（core.abilities.add、ひらめき・継承・才、保存の長さの検査）
// - M15 の値に戻した config（helpers/rng-digest.js の withM15Values）では、引き直さない選手の events・state・乱数の並びが
//   M16 の前と同じ（M16 の前のエンジン〔HEAD 3fb3ff0〕で測った要約と比べる）
// - sim：rerollBest.counts、referenceTeammateBonuses、m16Goals、PlayerRecord の zone…・abilityCount、X5 の上限 4%
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');
const { rngDigest, stepDigest, withM15Values } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const core = Dopa.core;
const REF = Dopa.createConfig(Dopa.configPatches.reference);
const NOG = Dopa.createConfig({ zone: { guaranteeTripleOrBetter: false } });
const M15 = withM15Values(C);
const EPS = 1e-12;
const deq = (a, b, m) => assert.deepStrictEqual(json(a), json(b), m);
const near = (a, b, m, tol) => assert.ok(Math.abs(a - b) <= (tol === undefined ? 1e-9 : tol), (m || '') + ' ' + a + ' / ' + b);
const ROOT = path.resolve(__dirname, '..', '..');

function codeOf(fn) {
  try {
    fn();
  } catch (e) {
    return e.code;
  }
  return null;
}

const OUT = C.slot.outcomes;
const I_TRIPLE = OUT.findIndex((o) => o.id === C.slot.tripleOrBetterFrom);
const I_HOMERUN = OUT.findIndex((o) => o.id === C.slot.homeRunOrBetterFrom);
const idx = (id) => OUT.findIndex((o) => o.id === id);

function makePlayer(over) {
  const kind = (over && over.kind) || 'batter';
  const stats = {};
  for (const s of C.player.stats[kind]) stats[s] = (over && over.statValue) || 20;
  const base = {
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
    breakthroughs: [],
  };
  const o = Object.assign({}, over || {});
  delete o.statValue;
  return Object.assign(base, o);
}

const entry = (id) => core.abilities.makeEntry(id, 'start', null, 0, null);

function spinInput(over) {
  return Object.assign({ player: makePlayer(), mode: 'normal', stage: 'high', year: 1, zone: true, schoolMult: 1, teammateBonus: 0 }, over || {});
}

// 抽選の結果（phase: 'teammates'）まで
function toTeammates(seed, config, opts) {
  const o = Object.assign({ mode: 'normal', name: 'ドパ太郎', position: 'short' }, opts || {});
  let s = E.newGame({ seed, now: 0 }, config).state;
  s = E.step(s, { type: 'chooseMode', mode: o.mode }, config).state;
  return E.step(s, { type: 'createPlayer', name: o.name, position: o.position }, config);
}

// ---------------------------------------------------------------------------
// config と企画書
// ---------------------------------------------------------------------------

test('config：M16 の新しい値（docs/api.md 20.6）と参照モードの固定（M15 の値）', () => {
  assert.equal(C.player.reroll.max, null);
  assert.equal(C.player.reroll.guardAfterGeniusMs, 600);
  assert.equal(C.teammates.bonusCap, null);
  assert.equal(C.teammates.bonusByRank.SS, 0.06);
  assert.equal(C.teammates.bonusByRank.S, 0.05);
  assert.equal(C.zone.guaranteeTripleOrBetter, true);
  assert.equal(C.zone.tripleOrBetterMult, 2.5, 'ゾーンの倍率は動かさない（D-188 (3)）');
  assert.equal(C.abilities.maxCount, null);
  assert.equal(C.slot.breakdownLabels.zoneText, '特大以上が出やすい（{mult}倍）。必ず1つ以上');
  deq(C.sim.rerollBest, { mode: 'normal', bonus: 0.09, counts: [10, 50] });
  deq(C.sim.referenceTeammateBonuses, [0.25, 0.36]);
  deq(C.sim.m16Goals, { mode: 'normal', bonus: 0, zoneHit: { min: 1 } });
  assert.equal(C.sim.m14Goals.breakthrough.max, 0.04, 'X5 の上限 4%（D-189）');
  assert.equal(C.sim.m14Goals.breakthrough.min, 0.005);
  deq(C.sim.overviewTeammateBonuses, [0, 0.09, 0.15], '不変条件の行は変えない');
  // 参照モードは M16 で変える値を M15 の値に固定（D-181 (3)）
  assert.equal(REF.player.reroll.max, 3);
  assert.equal(REF.teammates.bonusCap, 0.15);
  assert.equal(REF.teammates.bonusByRank.SS, 0.05);
  assert.equal(REF.zone.guaranteeTripleOrBetter, false);
  assert.equal(REF.abilities.maxCount, 5);
  // withM15Values（テストの道具）も同じ値
  assert.equal(M15.player.reroll.max, 3);
  assert.equal(M15.teammates.bonusCap, 0.15);
  assert.equal(M15.teammates.bonusByRank.SS, 0.05);
  assert.equal(M15.zone.guaranteeTripleOrBetter, false);
  assert.equal(M15.abilities.maxCount, 5);
});

test('上限なし（null）の読み方：bonusCap・abilities.maxCount・player.reroll.max を直接読むのは補助関数と config の定義だけ（D-188 (1)）', () => {
  const files = fs.readdirSync(path.join(ROOT, 'src', 'engine')).filter((f) => f.endsWith('.js')).map((f) => path.join('src', 'engine', f));
  files.push(path.join('tools', 'sim.mjs'));
  // 読んでよい行（補助関数の中）。config.js の定義（キーと参照モードの差分）は別に許す
  const allowed = [
    ['src/engine/teammates.js', 'const cap = cfg(config).teammates.bonusCap;'], // bonusLimit
    ['src/engine/abilities.js', 'const max = cfg(config).abilities.maxCount;'], // isFull
    ['src/engine/abilities.js', 'const max = C.abilities.maxCount;'], // lengthLimit
    ['src/engine/game.js', 'const max = cfg(C).player.reroll.max;'], // rerollInfo
  ];
  const hits = [];
  for (const rel of files) {
    const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
    lines.forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '').trim();
      if (!/bonusCap|abilities\.maxCount|reroll\.max/.test(code)) return;
      const where = rel.split(path.sep).join('/');
      if (where === 'src/engine/config.js') return;
      if (allowed.some(([f, text]) => f === where && code === text)) return;
      hits.push(where + ':' + (i + 1) + ' ' + code);
    });
  }
  deq(hits, [], '補助関数の外で直接読んでいる');
});

// ---------------------------------------------------------------------------
// Q1：引き直しを何回でも
// ---------------------------------------------------------------------------

test('Q1：rerollInfo は上限なしなら rerollsLeft null・canReroll true、数なら残りの数（0未満にしない）', () => {
  const s = { setup: { rerolls: 7 } };
  deq(core.game.rerollInfo(s, C), { rerollsMax: null, rerollsLeft: null, rerolls: 7, canReroll: true });
  deq(core.game.rerollInfo(s, M15), { rerollsMax: 3, rerollsLeft: 0, rerolls: 7, canReroll: false });
  deq(core.game.rerollInfo({ setup: { rerolls: 1 } }, M15), { rerollsMax: 3, rerollsLeft: 2, rerolls: 1, canReroll: true });
  deq(core.game.rerollInfo({ setup: {} }, C), { rerollsMax: null, rerollsLeft: null, rerolls: 0, canReroll: true });
  deq(core.game.rerollInfo(s, C, 2), { rerollsMax: null, rerollsLeft: null, rerolls: 2, canReroll: true });
});

test('Q1：抽選の結果の pending は rerollsLeft null・rerollsMax null・rerolls・canReroll。何十回でも引き直せる', () => {
  const a = toTeammates(31);
  deq(a.state.pending, { type: 'chooseTeammates', max: C.teammates.maxCount, canBack: true, rerollsLeft: null, rerollsMax: null, rerolls: 0, canReroll: true });
  let r = a;
  for (let k = 1; k <= 60; k++) {
    r = E.step(r.state, { type: 'reroll' });
    deq(r.events[0], { type: 'playerRerolled', reroll: k, left: null, draw: k });
    assert.equal(r.state.setup.rerolls, k);
    assert.equal(r.state.setup.draws, k);
    deq(r.state.pending, { type: 'chooseTeammates', max: C.teammates.maxCount, canBack: true, rerollsLeft: null, rerollsMax: null, rerolls: k, canReroll: true });
    // 抽選は core.rng.fork(選手を作る前の乱数, 番号) の列（M14 のまま）
    if (k % 15 === 0) {
      const base = a.state.setup.prev;
      const direct = core.player.create({ name: 'ドパ太郎', position: 'short', mode: 'normal', id: base.setup.playerId }, core.rng.fork(base.rng, k), C);
      deq(r.state.player, direct.player);
      deq(r.state.rng, direct.rng);
    }
  }
  // そのあともチームメイトを選んで進める
  assert.equal(E.step(r.state, { type: 'chooseTeammates', teammates: [] }).state.phase, 'spin');
});

test('Q1：同じシードと同じ引き直しの回数なら同じ抽選。戻っても回数は戻らない（D-156）', () => {
  const twice = (k) => {
    let r = toTeammates(77);
    for (let i = 0; i < k; i++) r = E.step(r.state, { type: 'reroll' });
    return r.state;
  };
  deq(twice(12), twice(12));
  // 5回引き直して戻り、また選手を作ると、番号5の列（回数は戻らない）
  let r = toTeammates(77);
  for (let i = 0; i < 5; i++) r = E.step(r.state, { type: 'reroll' });
  const back = E.step(r.state, { type: 'back' }).state;
  assert.equal(back.setup.rerolls, 5);
  const again = E.step(back, { type: 'createPlayer', name: 'ドパ太郎', position: 'short' }).state;
  assert.equal(again.pending.rerolls, 5);
  assert.equal(again.pending.canReroll, true);
  deq(again.player, twice(5).player);
});

test('Q1：数の上限がある config（M15 の値）では今までどおり3回まで。left は残りの数', () => {
  let r = toTeammates(5, M15);
  for (let k = 1; k <= 3; k++) {
    r = E.step(r.state, { type: 'reroll' }, M15);
    assert.equal(r.events[0].left, 3 - k);
  }
  assert.equal(r.state.pending.canReroll, false);
  assert.equal(codeOf(() => E.step(r.state, { type: 'reroll' }, M15)), 'BAD_PHASE');
});

// ---------------------------------------------------------------------------
// Q2：チームメイトの成長ボーナスの上限なし
// ---------------------------------------------------------------------------

test('Q2：clampBonus・bonusLimit・bonusRangeMax・teammateBonusMax（上限なしと数の上限）', () => {
  const T = core.teammates;
  assert.equal(T.bonusLimit(C), Infinity);
  assert.equal(T.bonusLimit(M15), 0.15);
  assert.equal(T.clampBonus(0.36, C), 0.36);
  assert.equal(T.clampBonus(0.36, M15), 0.15);
  assert.equal(T.clampBonus(-0.1, C), 0);
  assert.equal(T.clampBonus(undefined, C), 0);
  assert.equal(T.clampBonus(null, M15), 0);
  assert.equal(T.capTotal([0.12, 0.12, 0.12], C), 0.36);
  assert.equal(T.capTotal([0.12, 0.12, 0.12], M15), 0.15);
  // 理論上いちばん大きい合計：(SS 6% + 頼れる先輩 2%) × 同じポジション 1.5 × 3人 = 36%（企画書 Q2）
  assert.equal(E.teammateBonusMax(), 0.36);
  assert.equal(E.teammateBonusMax(C), 0.36);
  const T_ = C.teammates;
  const expected = (Math.max(...Object.values(T_.bonusByRank)) + C.abilities.rare.reliableSenior.teammateBonusAdd) * Math.max(...Object.values(T_.positionMatch).map((x) => x.mult)) * T_.maxCount;
  near(E.teammateBonusMax(), expected, 'config から組み立てた値', 1e-6);
  assert.equal(E.teammateBonusMax(REF), 0.315, '参照モードは SS +5%');
  assert.equal(T.bonusRangeMax(C), 0.36);
  assert.equal(T.bonusRangeMax(M15), 0.15);
});

test('Q2：SS 3人（同じポジション・頼れる先輩）の合計は +36%。おすすめは上限で切らない合計で選ぶ', () => {
  const me = makePlayer({ position: 'short' });
  const ss = (id, extra) => Object.assign(makeSaved(C, { id, statValue: 95 }), { potentialAdjust: 8, mode: 'normal', position: 'short' }, extra || {});
  const three = ['pss00001', 'pss00002', 'pss00003'].map((id) => ss(id, { abilities: ['reliableSenior'] }));
  for (const p of three) assert.equal(E.teammateEval(p).rank, 'SS');
  near(E.teammateBonusTotalFor(me, three), 0.36);
  near(E.teammateBonusTotalFor(me, three), E.teammateBonusMax());
  assert.equal(E.teammateBonusTotalFor(me, three, M15), 0.15);
  // おすすめ：上限なしなら SS 3人（36%）。上限 0.15 なら合計は同じ 15% で、評価の和などで決まる
  const roster = three.concat([makeSaved(C, { id: 'pb000001', statValue: 60 })]);
  const rec = E.recommendTeammates(me, roster);
  deq(rec.ids.slice().sort(), ['pss00001', 'pss00002', 'pss00003']);
  near(rec.total, 0.36);
  assert.equal(E.recommendTeammates(me, roster, M15).total, 0.15);
  // chooseTeammates：state.teammateBonus は上限で切らない合計
  let s = toTeammates(3).state;
  const r = E.step(s, { type: 'chooseTeammates', teammates: three });
  near(r.state.teammateBonus, 0.36);
  near(r.events[0].bonusTotal, 0.36);
});

test('Q2：newGame の teammateBonus と slot.growthMult は上限なしなら切らない（+36% で ×1.36）', () => {
  assert.equal(E.newGame({ seed: 1, teammateBonus: 0.36 }).state.teammateBonus, 0.36);
  assert.equal(E.newGame({ seed: 1, teammateBonus: 0.36 }, M15).state.teammateBonus, 0.15);
  const g = core.slot.growthMult({ growthType: 'normal', stage: 'high', abilities: [], mode: 'normal', teammateBonus: 0.36 });
  near(g.multParts.teammates, 1.36);
  near(g.info.teammateBonus, 0.36);
  const g15 = core.slot.growthMult({ growthType: 'normal', stage: 'high', abilities: [], mode: 'normal', teammateBonus: 0.36 }, M15);
  near(g15.multParts.teammates, 1.15);
});

test('Q2：大会に +36% が効く（upperMult・distFor。null で黙って0や0.15に切られない。D-188 (1)）', () => {
  const T = core.tournament;
  const u36 = T.upperMult({ teammateBonus: 0.36, abilities: [] });
  const u15 = T.upperMult({ teammateBonus: 0.15, abilities: [] });
  near(u36.teammates, 1 + C.teammates.tournament.perBonus * 0.36);
  near(u36.teammates, 2.44);
  near(u15.teammates, 1.6);
  assert.ok(u36.mult > u15.mult);
  // M15 の値（上限 0.15）なら 0.36 は 0.15 に切られる
  near(T.upperMult({ teammateBonus: 0.36, abilities: [] }, M15).teammates, 1.6);
  for (const type of ['public', 'elite', 'rising', 'poor', 'kids']) {
    const d36 = T.distFor({ schoolType: type, teammateBonus: 0.36, abilities: [] });
    const d15 = T.distFor({ schoolType: type, teammateBonus: 0.15, abilities: [] });
    const d0 = T.distFor({ schoolType: type, teammateBonus: 0, abilities: [] });
    const sum = (d) => d.reduce((a, b) => a + b, 0);
    near(sum(d36), 1, type + ' の合計');
    for (const p of d36) assert.ok(p >= 0, type + ' の各段は0以上');
    const upper = (d) => sum(d.slice(C.tournament.upperFromTier));
    assert.ok(upper(d36) > upper(d15) - EPS, type + ' 上の段は +15% 以上');
    assert.ok(upper(d36) > upper(d0), type + ' 上の段は0より大きい');
    assert.ok(d36[0] <= d15[0] + EPS, type + ' いちばん下は減る');
  }
  // 上の段の合計 × 2.44 が1未満なら上の段は元の 2.44 倍（いちばん下が減る）、1以上ならいちばん下を0にして上の段を
  // 元の比率で割り戻す（absorbLoss。企画書 Q2）。両方の場合を通る
  const seen = { scaled: 0, renorm: 0 };
  for (const type of ['public', 'elite', 'rising', 'poor', 'kids']) {
    const base = C.tournament.dist[type];
    const d = T.distFor({ schoolType: type, teammateBonus: 0.36, abilities: [] });
    const bu = base.slice(1).reduce((a, b) => a + b, 0);
    if (bu * 2.44 < 1) {
      seen.scaled++;
      for (let i = 1; i < base.length; i++) near(d[i], base[i] * 2.44, type + ' 段' + i);
      near(d[0], 1 - bu * 2.44, type + ' いちばん下');
    } else {
      seen.renorm++;
      assert.equal(d[0], 0, type);
      for (let i = 1; i < base.length; i++) near(d[i], base[i] / bu, type + ' 段' + i);
    }
  }
  assert.ok(seen.scaled > 0 && seen.renorm > 0, JSON.stringify(seen));
});

// ---------------------------------------------------------------------------
// Q3：ドパゾーンの年の保証
// ---------------------------------------------------------------------------

// 保証なしで回したあとの乱数から、20.1 の手順を手で再現する（候補 → 番号 → 役 → 伸び →〔超特大以上で才を持っていなければ〕才の抽選）
function replayGuarantee(input, rng) {
  const off = core.slot.spin(input, rng, NOG);
  const reels = off.events[0].reels;
  if (input.zone !== true || off.events[0].injured || reels.some((x) => idx(x.outcome) >= I_TRIPLE)) return { off, boost: null, rng: off.rng };
  const cands = core.slot.zoneCandidates(input.player, input.mode, C);
  if (cands.length === 0) return { off, boost: null, rng: off.rng };
  const r = core.rng.stream(off.rng);
  const stat = cands[r.int(0, cands.length - 1)];
  const ids = input.player.abilities.map((a) => a.id);
  const table = core.slot.outcomeTable({ mode: input.mode, genius: input.player.genius, zone: true, abilities: ids }, stat);
  const k = r.weightedIndex(table.slice(I_TRIPLE).map((t) => t.prob));
  const index = I_TRIPLE + k;
  const roll = r.int(table[index].min, table[index].max);
  if (index >= I_HOMERUN && !ids.includes(core.abilities.talentId(stat))) r.chance(C.acquisition.homeRunTalentProb);
  return { off, boost: { stat, outcome: OUT[index].id, roll }, rng: r.state(), cands };
}

test('Q3：保証の年は「保証なしで回した乱数のあとに 番号 → 役 → 伸び の3つ」。置き換えたリールと stats[stat]、zoneBoost', () => {
  let rng = core.rng.create(1601);
  let boosted = 0;
  let natural = 0;
  let homeRuns = 0;
  for (let i = 0; i < 3000; i++) {
    const player = makePlayer({ statValue: 20 + (i % 70), genius: i % 7 === 0 });
    const input = spinInput({ player, mode: ['normal', 'easy', 'veryEasy'][i % 3], schoolMult: 1.2, teammateBonus: 0.09 });
    const g = core.slot.spin(input, rng, C);
    const rep = replayGuarantee(input, rng);
    deq(g.rng, rep.rng, '乱数の並び ' + i);
    const ev = g.events[0];
    assert.ok('zoneBoost' in ev);
    if (!rep.boost) {
      natural++;
      assert.equal(ev.zoneBoost, null);
      deq(g.events.map((e) => (e.type === 'spin' ? Object.assign({}, e, { zoneBoost: undefined }) : e)), rep.off.events.map((e) => (e.type === 'spin' ? Object.assign({}, e, { zoneBoost: undefined }) : e)));
    } else {
      boosted++;
      assert.equal(ev.zoneBoost, rep.boost.stat);
      const reel = ev.reels.find((x) => x.stat === rep.boost.stat);
      const offReel = rep.off.events[0].reels.find((x) => x.stat === rep.boost.stat);
      assert.equal(reel.outcome, rep.boost.outcome);
      assert.equal(reel.roll, rep.boost.roll);
      assert.equal(reel.before, offReel.before, 'before は同じ');
      const cap = core.slot.statCapOf(player, reel.stat, input.mode);
      const applied = core.slot.applyGain(reel.before, reel.roll * ev.mult, { mode: input.mode, limitless: false, cap });
      deq([reel.gain, reel.after, reel.halved, reel.capped], [applied.gain, applied.after, applied.halved, applied.capped]);
      assert.equal(g.player.stats[reel.stat], reel.after, '選手の能力も置き換える');
      // ほかのリールは保証なしと同じ
      ev.reels.forEach((x, j) => {
        if (x.stat !== reel.stat) deq(x, rep.off.events[0].reels[j]);
      });
      assert.ok(idx(reel.outcome) >= I_TRIPLE);
      if (idx(reel.outcome) >= I_HOMERUN) homeRuns++;
    }
    rng = g.rng;
  }
  assert.ok(boosted > 300 && natural > 300, '保証の年 ' + boosted + '・ふつうに出た年 ' + natural);
  assert.ok(homeRuns > 0, '置き換えたリールが超特大以上の年もある');
});

test('Q3：候補が1本でも乱数を3つ引く（r.int(0, 0) も使う）', () => {
  // 遊撃手：パワー以外を上限（100）にして、パワーだけが候補。パワーの才を持たせて才の抽選を起こさない
  const stats = {};
  for (const s of C.player.stats.batter) stats[s] = 100;
  stats.power = 30;
  const player = makePlayer({ stats, initialStats: Object.assign({}, stats), abilities: [entry('talent:power')] });
  deq(core.slot.zoneCandidates(player, 'normal'), ['power']);
  let rng = core.rng.create(77);
  let seen = 0;
  for (let i = 0; i < 400 && seen < 30; i++) {
    const input = spinInput({ player });
    const off = core.slot.spin(input, rng, NOG);
    const g = core.slot.spin(input, rng, C);
    if (!off.events[0].reels.some((x) => idx(x.outcome) >= I_TRIPLE)) {
      seen++;
      const r = core.rng.stream(off.rng);
      assert.equal(r.int(0, 0), 0);
      r.float();
      r.float();
      deq(g.rng, r.state(), '3つ引いた');
      assert.equal(g.events[0].zoneBoost, 'power');
    }
    rng = g.rng;
  }
  assert.ok(seen >= 30);
});

test('Q3：候補がない年（全部上限・特大以上の重みが0）とケガの年とゾーンでない年は何もしない（乱数は今までどおり）', () => {
  // 全部上限
  const stats = {};
  for (const s of C.player.stats.batter) stats[s] = 100;
  const full = makePlayer({ stats, initialStats: Object.assign({}, stats) });
  deq(core.slot.zoneCandidates(full, 'normal'), []);
  // 特大以上の重みが0（モードの特大以上の倍率を0にした config）
  const zeroW = Dopa.createConfig({ modes: { normal: { tripleOrBetterMult: 0 } } });
  deq(core.slot.zoneCandidates(makePlayer(), 'normal', zeroW), []);
  let rng = core.rng.create(5);
  let injuredZone = 0;
  for (let i = 0; i < 2000; i++) {
    const cases = [
      [spinInput({ player: full }), C],
      [spinInput(), zeroW],
      [spinInput({ zone: false }), C],
      [spinInput({ player: makePlayer({ abilities: [entry('injuryProne')] }) }), C],
    ];
    for (const [input, config] of cases) {
      const g = core.slot.spin(input, rng, config);
      // ケガがちの選手はケガの年だけを比べる（ケガでない年は保証が起きうる）
      if (input.player.abilities.length > 0 && !g.events[0].injured) continue;
      const off = core.slot.spin(input, rng, Dopa.createConfig(config === zeroW ? { modes: { normal: { tripleOrBetterMult: 0 } }, zone: { guaranteeTripleOrBetter: false } } : { zone: { guaranteeTripleOrBetter: false } }));
      deq(g.rng, off.rng);
      deq(g.events, off.events);
      assert.equal(g.events[0].zoneBoost, null);
      if (g.events[0].injured && g.events[0].zone) injuredZone++;
    }
    rng = core.slot.spin(spinInput({ zone: false }), rng, C).rng;
  }
  assert.ok(injuredZone > 0, 'ケガの年（ゾーン）も通った ' + injuredZone);
});

test('Q3：ゾーンの年（ケガでなく候補がある年）は必ず特大以上が1本以上。保証なしの config では 100% にならない', () => {
  let rng = core.rng.create(9);
  let eligible = 0;
  let without = 0;
  for (let i = 0; i < 5000; i++) {
    const player = makePlayer({ statValue: 10 + (i % 85), abilities: i % 5 === 0 ? [entry('injuryProne')] : [] });
    const input = spinInput({ player, mode: ['normal', 'easy', 'veryEasy'][i % 3] });
    const g = core.slot.spin(input, rng, C);
    const off = core.slot.spin(input, rng, NOG);
    const ev = g.events[0];
    if (!ev.injured && core.slot.zoneCandidates(player, input.mode).length > 0) {
      eligible++;
      assert.ok(ev.reels.some((x) => idx(x.outcome) >= I_TRIPLE), '特大以上がある ' + i);
      if (!off.events[0].reels.some((x) => idx(x.outcome) >= I_TRIPLE)) without++;
    }
    rng = g.rng;
  }
  assert.ok(eligible > 3000);
  assert.ok(without > 0, '保証なしでは特大以上のない年がある');
});

test('Q3：置き換えたリールが超特大以上なら才の抽選に入る（能力の並び順。才を持っていなければ得ることがある）', () => {
  let rng = core.rng.create(321);
  let gained = 0;
  for (let i = 0; i < 20000 && gained < 5; i++) {
    const input = spinInput({ player: makePlayer({ genius: true }), mode: 'veryEasy' });
    const g = core.slot.spin(input, rng, C);
    const ev = g.events[0];
    if (ev.zoneBoost) {
      const reel = ev.reels.find((x) => x.stat === ev.zoneBoost);
      const got = g.events.filter((e) => e.type === 'abilityGained');
      if (idx(reel.outcome) < I_HOMERUN) assert.equal(got.length, 0);
      else if (got.length) {
        assert.equal(got[0].ability.id, core.abilities.talentId(ev.zoneBoost));
        assert.equal(got[0].source, 'homeRun');
        gained++;
      }
    }
    rng = g.rng;
  }
  assert.ok(gained >= 5, '保証のリールから才を得た ' + gained);
});

test('Q3：参照モードは保証なし（spin の zoneBoost は null のまま）。ゾーンの年は保証なしの config と同じ', () => {
  let rng = core.rng.create(44);
  for (let i = 0; i < 1000; i++) {
    const input = spinInput({ player: makePlayer({ statValue: 20 + (i % 60) }) });
    const a = core.slot.spin(input, rng, REF);
    assert.equal(a.events[0].zoneBoost, null);
    rng = a.rng;
  }
});

test('Q3：通しプレイ（game.step）の spin にも zoneBoost。ゾーンの成果（zoneRun）は置き換えたあとの伸びで数える', () => {
  let boosts = 0;
  for (let seed = 1; seed <= 80 && boosts < 3; seed++) {
    let s = E.newGame({ seed, now: 0 }).state;
    const opts = { mode: 'veryEasy', policy: 'smart' };
    for (let k = 0; k < 500 && s.phase !== 'result'; k++) {
      const action = Dopa.sim.autoAction(s, opts);
      const r = E.step(s, action);
      const ev = r.events.find((e) => e.type === 'spin');
      if (ev) {
        assert.ok('zoneBoost' in ev);
        if (ev.zoneBoost) {
          boosts++;
          assert.equal(ev.zone, true);
          const reel = ev.reels.find((x) => x.stat === ev.zoneBoost);
          assert.equal(r.state.player.stats[ev.zoneBoost], reel.after);
          if (s.career.zoneRun && r.state.career.zoneRun) {
            near(r.state.career.zoneRun.gain - s.career.zoneRun.gain, ev.reels.reduce((a, x) => a + x.gain, 0), 'zoneRun の伸び', 1e-9);
          }
        }
      }
      s = r.state;
    }
  }
  assert.ok(boosts >= 3, '通しプレイで保証が起きた ' + boosts);
});

// ---------------------------------------------------------------------------
// Q4：特殊能力の持てる数の上限なし
// ---------------------------------------------------------------------------

test('Q4：isFull・lengthLimit・add（上限なしなら full にならない。数の上限なら今までどおり）', () => {
  const A = core.abilities;
  const ids = ['talent:power', 'talent:speed', 'talent:arm', 'talent:eye', 'bigStage', 'zoneBody', 'practiceDemon'];
  const list = ids.map(entry);
  assert.equal(A.isFull(list, C), false);
  assert.equal(A.isFull(list.slice(0, 5), M15), true);
  assert.equal(A.isFull(list.slice(0, 4), M15), false);
  const total = Object.keys(C.abilities.talent.names).length + Object.keys(C.abilities.rare).length + Object.keys(C.abilities.minus).length;
  assert.equal(A.lengthLimit(C), total);
  assert.equal(total, 21);
  assert.equal(A.lengthLimit(M15), 5);
  assert.equal(A.add(list, entry('limitless'), C).result, 'added');
  assert.equal(A.add(list, entry('limitless'), C).abilities.length, 8);
  assert.equal(A.add(list, entry('bigStage'), C).result, 'owned');
  assert.equal(A.add(list.slice(0, 5), entry('limitless'), M15).result, 'full');
});

test('Q4：超特大以上の才・ひらめき・継承は6つ目以降も得る（abilityMissed の full は出ない）', () => {
  // 才（スロット）：5つ持っていても、持っていないパワーの才を得られる
  const five = ['talent:contact', 'talent:speed', 'talent:arm', 'talent:defense', 'talent:eye'].map(entry);
  let rng = core.rng.create(13);
  let gained = 0;
  for (let i = 0; i < 20000 && gained === 0; i++) {
    const res = core.slot.spin(spinInput({ mode: 'veryEasy', player: makePlayer({ genius: true, abilities: five }) }), rng, C);
    assert.equal(res.events.filter((e) => e.type === 'abilityMissed').length, 0);
    if (res.events.some((e) => e.type === 'abilityGained')) {
      gained++;
      assert.equal(res.player.abilities.length, 6);
    }
    rng = res.rng;
  }
  assert.equal(gained, 1);
  // ひらめき
  const M = core.milestone;
  const seven = ['practiceDemon', 'bigStage', 'talent:power', 'talent:arm', 'talent:eye', 'zoneBody', 'limitless'].map(entry);
  rng = core.rng.create(8);
  let insp = 0;
  for (let i = 0; i < 3000; i++) {
    const res = M.run({ player: makePlayer({ abilities: seven }), stage: 'high', year: 3, schoolType: 'poor' }, rng, C);
    rng = res.rng;
    for (const e of res.events) {
      assert.notEqual(e.type, 'abilityMissed');
      if (e.type === 'abilityGained') insp++;
    }
  }
  assert.ok(insp > 0, 'ひらめきで8つ目以降を得た ' + insp);
  // 継承
  const ALWAYS = Dopa.createConfig({ teammates: { inherit: { baseProb: 1 } } });
  const mates = ['scoutFavorite', 'reliableSenior', 'zoneBody'].map((id, i) => ({
    id: 'pm' + i, name: '先輩' + i, kind: 'batter', position: 'short', abilities: [id], highSchoolDrafted: false, inherited: null,
  }));
  const res = core.teammates.rollInherit({ player: makePlayer({ abilities: five }), teammates: mates, stage: 'high', year: 3 }, core.rng.create(8), ALWAYS);
  deq(res.events.map((e) => e.type), ['abilityGained', 'abilityGained', 'abilityGained']);
  assert.equal(res.player.abilities.length, 8);
  deq(res.teammates.map((t) => t.inherited), ['scoutFavorite', 'reliableSenior', 'zoneBody']);
});

test('Q4：6つ以上持つ選手を保存して読み直せる。上限5の config（前の版の読み方）では捨てて dropped に数える', () => {
  const S = core.save;
  const many = ['talent:contact', 'talent:power', 'talent:speed', 'talent:arm', 'talent:defense', 'talent:eye', 'bigStage', 'zoneBody', 'limitless', 'chokes'];
  const players = [
    makeSaved(C, { id: 'pmany0001', abilities: many }),
    makeSaved(C, { id: 'pfew00001', abilities: many.slice(0, 3) }),
    makeSaved(C, { id: 'pmany0002', abilities: many.slice(0, 6) }),
    makeSaved(C, { id: 'pfew00002', abilities: many.slice(0, 5) }),
  ];
  let store = S.emptyStore();
  for (const p of players) store = S.addPlayer(store, p).store;
  const text = S.serialize(store);
  const back = S.parse(text);
  assert.equal(back.ok, true);
  assert.equal(back.dropped, 0);
  deq(back.store.players.map((p) => p.abilities.length), [10, 3, 6, 5]);
  deq(back.store.players, store.players);
  // 上限5の config：6つ以上の2人だけ捨て、ほかは無傷
  const old = S.parse(text, M15);
  assert.equal(old.ok, true);
  assert.equal(old.dropped, 2);
  deq(old.store.players.map((p) => p.id), ['pfew00001', 'pfew00002']);
  deq(old.store.players, store.players.filter((p) => p.abilities.length <= 5));
  // 長さの上限（識別子の数 21）を超える配列は読まない
  const all = Object.keys(C.abilities.talent.names).map((k) => 'talent:' + k).concat(Object.keys(C.abilities.rare), Object.keys(C.abilities.minus));
  assert.equal(S.normalizePlayer(makeSaved(C, { id: 'ptoo00001', abilities: all.concat(['futureAbility']) })), null);
});

test('Q4：スカウト評価の特殊能力の分は持っているものをすべて足す（今の式のまま）。称号「才能の塊」は5つ以上', () => {
  const ids = ['talent:power', 'talent:speed', 'bigStage', 'zoneBody', 'scoutFavorite', 'limitless', 'chokes'];
  const expected = ids.reduce((a, id) => a + core.abilities.scoutOf(id), 0);
  near(core.abilities.scoutBonus(ids), expected);
  assert.equal(C.result.titles.find((t) => t.id === 'talented').minAbilities, 5);
});

// ---------------------------------------------------------------------------
// M15 の値に戻した config では M16 の前と同じ（docs/api.md 20節の冒頭）
// ---------------------------------------------------------------------------

// M16 の前のエンジン（HEAD 3fb3ff0 の src/engine。T-1601 の作業で別の場所に写して回した）で、
// rngDigest(Dopa, withM15Values(Dopa.config))・stepDigest(Dopa, withM15Values(Dopa.config), 300)・
// stepDigest(Dopa, withM15Values(参照モードの config), 120) を回した値
const PRE_M16 = {
  rng: { hash: '55ba9ca182850e297a009b8929f30ddf6baad670ba121271b576b72241fd40a7', steps: 5204, plays: 160 },
  step: { hash: '641c0b4d059b7a45b35724c440a432053585c4ed8a2c022df41333969c6afdfd', steps: 9435, plays: 300, zoneEnds: 563 },
  ref: { hash: 'cfecba68b34872eeddaf6d1f8efdfe52087f3ef8310fa36db5293be11be6f301', steps: 3594, plays: 120, zoneEnds: 225 },
};

test('M15 の値に戻した config（withM15Values）では、引き直さない選手の events・state・乱数の並びが M16 の前と同じ', () => {
  deq(rngDigest(Dopa, M15), PRE_M16.rng);
  deq(stepDigest(Dopa, M15, 300), PRE_M16.step);
  deq(stepDigest(Dopa, withM15Values(REF), 120), PRE_M16.ref);
  // 参照モードは M16 の値をもとから固定しているので、withM15Values を通さなくても同じ
  deq(stepDigest(Dopa, REF, 120), PRE_M16.ref);
  // M16 の既定では変わる（Q3・Q4 で乱数の並びが変わる）
  assert.notEqual(stepDigest(Dopa, C, 300).hash, PRE_M16.step.hash);
});

// ---------------------------------------------------------------------------
// sim
// ---------------------------------------------------------------------------

test('sim：pickBestDraw は上限なしでも count の回数で止まる。rerollBest は1以上の整数', () => {
  const a = toTeammates(12).state;
  const best = core.sim.pickBestDraw(a, 6, C);
  const draws = [a];
  for (let k = 1; k <= 6; k++) draws.push(E.step(draws[k - 1], { type: 'reroll' }).state);
  const key = (p) => {
    let t = 0;
    for (const x of p.abilities) {
      const kind = core.abilities.kindOf(x.id);
      t += kind === 'minus' ? -1 : kind ? 1 : 0;
    }
    return [p.genius ? 1 : 0, core.draft.overall(p.initialStats), t];
  };
  const better = (x, y) => {
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
    return false;
  };
  let want = draws[0];
  for (const d of draws.slice(1)) if (better(key(d.player), key(want.player))) want = d;
  deq(best, want);
  assert.ok(best.setup.rerolls <= 6);
  for (const bad of [true, 0, -1, 1.5, '3', null]) assert.throws(() => core.sim.pickBestDraw(a, bad, C), String(bad));
  assert.throws(() => core.sim.specOf({ n: 5, rerollBest: true }, C));
  assert.equal(core.sim.specOf({ n: 5, rerollBest: 50 }, C).rerollBest, 50);
});

test('sim：stage2Plan に rerollBest（counts ごと）と reference（3モード × referenceTeammateBonuses）', () => {
  const plan = Dopa.sim.stage2Plan({ seed: 3, n: 20, nBig: 30, nSchool: 25, nI9: 40, nRerollBest: 15 });
  deq(plan.rerollBest.map((s) => [s.mode, s.teammateBonus, s.rerollBest, s.n]), [['normal', 0.09, 10, 15], ['normal', 0.09, 50, 15]]);
  deq(plan.reference.map((s) => [s.mode, s.teammateBonus, s.n]), [
    ['normal', 0.25, 20], ['normal', 0.36, 20], ['easy', 0.25, 20], ['easy', 0.36, 20], ['veryEasy', 0.25, 20], ['veryEasy', 0.36, 20],
  ]);
  assert.equal(plan.reference.some((s) => s.rerollBest), false);
  assert.equal(plan.overview.length, 9);
});

test('sim：PlayerRecord の zone…・abilityCount と SimReport.extra.m16。m16Goals は既定で合格、保証なしでは不合格', () => {
  const a = core.sim.simulate(core.sim.specOf({ n: 200, seed: 16000, mode: 'normal' }, C), 0, 200, C);
  for (const k of ['zoneYears', 'zoneEligibleYears', 'zoneHitYears', 'zoneBoosts', 'zoneBoostGainSum', 'zoneBoostSmall', 'zoneGainSum', 'abilityCount']) {
    assert.equal(a[k].length, 200, k);
  }
  for (let i = 0; i < 200; i++) {
    assert.ok(a.zoneEligibleYears[i] <= a.zoneYears[i]);
    assert.equal(a.zoneHitYears[i], a.zoneEligibleYears[i], '保証で対象の年は必ず特大以上');
    assert.ok(a.zoneBoosts[i] <= a.zoneEligibleYears[i]);
    assert.ok(a.zoneBoostSmall[i] <= a.zoneBoosts[i]);
  }
  const rep = core.sim.finish(core.sim.specOf({ n: 200, seed: 16000, mode: 'normal' }, C), a, C);
  const z = rep.extra.m16.zone;
  assert.ok(z.years > 50 && z.eligible > 0 && z.boosts > 0);
  assert.equal(z.hitRate, 1);
  near(z.boostRate, z.boosts / z.years);
  assert.ok(z.boostGainMean > 0);
  assert.equal(rep.extra.m16.abilityCounts.reduce((x, y) => x + y, 0), 200);
  const g = Dopa.sim.m16Goals([rep], C);
  assert.equal(g.pass, true);
  assert.equal(g.items[0].id, 'Q3');
  assert.equal(g.items[0].n, z.eligible);
  // 保証なしの config：特大以上のない年が残るので不合格
  const off = core.sim.finish(core.sim.specOf({ n: 200, seed: 16000, mode: 'normal' }, NOG), core.sim.simulate(core.sim.specOf({ n: 200, seed: 16000, mode: 'normal' }, NOG), 0, 200, NOG), NOG);
  assert.ok(off.extra.m16.zone.hitRate < 1);
  assert.equal(off.extra.m16.zone.boosts, 0);
  assert.equal(core.sim.m16Goals([off], NOG).pass, false);
  assert.throws(() => core.sim.m16Goals([], C), /M16 の目標の判定に要る行/);
  // 古い記録（列のない Acc）は数えない
  const legacy = core.sim.emptyAcc();
  for (const k of ['zoneYears', 'abilityCount']) delete legacy[k];
  assert.equal(core.sim.m16Extra(legacy, 0, C).zone, null);
});

test('sim：stage2 の戻り値に m16Goals（{ items, pass }）', () => {
  const plan = Dopa.sim.stage2Plan({ seed: 5, n: 40, nBig: 40, nSchool: 40, nI9: 40 });
  const overview = plan.overview.map((s) => Dopa.sim.run(s));
  const schools = {};
  for (const s of plan.schools) schools[s.forcedSchools.high] = Dopa.sim.run(s);
  const judged = Dopa.sim.stage2({ overview, schools });
  assert.ok(judged.m16Goals && Array.isArray(judged.m16Goals.items));
  assert.equal(judged.m16Goals.pass, judged.m16Goals.items.every((x) => x.result.pass));
  assert.equal(judged.m16Goals.items[0].id, 'Q3');
});
