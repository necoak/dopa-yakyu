'use strict';
// T-601：ドラフトのあとの選択と、入団・引退の流れ（src/engine/game.js の draft・decideDraft、src/engine/draft.js）
// 企画書：進路とドラフト（フローチャート、ドラフトのあとの選択、指名されたときの伸び）、
//         バランス設計 ＞ 社会人ルートが有利になりすぎない仕掛け（入団した選手だけ保存、伸びしろ補正）、チームメイト（継承率）
// 決定：D-053（社会人で指名漏れなら引退。保存しない）、D-054（高校・大学のドラフトのあとの選択）、
//       D-055（育成なし）、D-056（入団時の伸び。モードの成長の補正もかける〔PO の決定〕）、D-057（球団なし）
// docs/api.md 4節（State.result・ending、DraftResult.decision、Ending）、5節（decideDraft）、6節（draftChoice）、
//   7節（ドラフト、ドラフトのあとの選択、乱数の順番、events の例）、8節（draftDecision・draftBonus・routeDecided・gameEnded）
//
// 経路を確かめやすいように、指名確率を 0 か 1 に寄せた config（SHARP：スカウト評価がライン以上なら必ず指名）で遊び、
// ドラフトの直前の state の能力を書き換えて「指名される」「指名されない」を選ぶ
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const core = Dopa.core;
const E = Dopa.engine;
const SIM = Dopa.sim;
const D = core.draft;
const SHARP = Dopa.createConfig({ draft: { logisticScale: 1e-9 } });
const SHARP_REF = Dopa.createConfig(Dopa.configPatches.reference, { draft: { logisticScale: 1e-9 } });
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);
const EPS = 1e-9;

function codeOf(fn) {
  try {
    fn();
  } catch (e) {
    return e.code || 'NO_CODE:' + e.message;
  }
  return null;
}

// kind のドラフトの直前（phase: 'draft'）まで進める。途中の選択は「拒否して進む・進む」（options の2つ目）。
// mode・config・position を選べる。高校の段階で workHigh に進むか university に進むかは、高校のドラフトの前に
// 能力を route に合わせて書き換えて決める。
// M9：社会人のドラフトは、opts.year の年（省略すると最後の年）のものまで進める。社会人の段階にいるあいだは、
// 戦力外にならず途中のドラフトで指名されないように、能力を WORK_STATS にそろえる
const WORK_STATS = 62;
function stateAtDraft(kind, opts) {
  const o = opts || {};
  const config = o.config || SHARP;
  const autoOpts = { mode: o.mode || 'normal', policy: 'smart', position: o.position || 'short' };
  const st = config.timeline.stages[kind];
  const year = o.year || (st.draftYears.length ? st.draftYears[st.draftYears.length - 1] : null);
  let state = E.newGame({ seed: o.seed || 31, now: 0 }, config).state;
  for (let i = 0; i < 300; i++) {
    if (state.phase === 'draft' && state.pending.kind === kind && (year === null || state.pending.year === year)) return state;
    if (state.phase === 'result') throw new Error(kind + ' のドラフトに届きません');
    const inWork = state.career && state.career.stage === kind && kind.startsWith('work');
    if (inWork) state = withStats(state, WORK_STATS);
    else if (state.phase === 'draft') {
      // 途中のドラフト：指名されないようにし（進む）、行き先を選ぶ（高校は総合で大学か社会人）
      const toWorkHigh = kind === 'workHigh';
      state = withStats(state, toWorkHigh ? 30 : 55);
    }
    let action = SIM.autoAction(state, autoOpts, config);
    if (action.type === 'decideDraft') action = { type: 'decideDraft', choice: state.pending.options[1] };
    state = E.step(state, action, config).state;
  }
  throw new Error('終わらない');
}

// 能力をすべて v にした写し（規則の入力を作るため。state の形は変えない）
function withStats(state, v) {
  const s = JSON.parse(JSON.stringify(state));
  for (const k of Object.keys(s.player.stats)) s.player.stats[k] = v;
  return s;
}

const lastDraft = (s) => s.career.stages[s.career.stages.length - 1].draft;
const types = (events) => events.map((e) => e.type);

// 入団時の伸びの期待値（伸ばす前の値で80以上なら半分〔伸びしろ無限は除く〕、モードの補正、上限）
function expectedJoinStats(player, rank, mode, config) {
  const growth = config.draft.joinBonusByRank[rank - 1] * config.modes[mode].growthMult;
  const limitless = player.abilities.some((a) => a.id === 'limitless');
  const cap = config.modes[mode].statCap;
  const out = {};
  for (const k of Object.keys(player.stats)) {
    const v = player.stats[k];
    const g = v >= config.slot.highStatThreshold && !limitless ? growth * config.slot.highStatGainMult : growth;
    out[k] = g > 0 && v + g > cap ? Math.max(v, cap) : v + g;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 高校のドラフト：指名 → 入団 / 拒否、指名漏れ → やめる / 進む
// ---------------------------------------------------------------------------

test('高校で指名：draft のあと draftChoice で止まる（options は join・refuse、joinBonus は順位の値）', () => {
  const before = withStats(stateAtDraft('high'), 95);
  const r = E.step(before, { type: 'draft' }, SHARP);
  deq(types(r.events), ['draft']);
  const d = r.events[0];
  assert.equal(d.drafted, true);
  assert.equal(d.rank, 1);
  assert.equal(d.decision, null);
  assert.ok(!('team' in d), 'D-057：球団はない');
  assert.equal(r.state.phase, 'draftChoice');
  deq(r.state.pending, {
    type: 'decideDraft', kind: 'high', drafted: true, rank: 1, options: ['join', 'refuse'],
    nextRoute: 'university', overall: 95, threshold: 50, joinBonus: 3, joinGrowth: 3, nextYear: null, release: null,
  });
  assert.equal(lastDraft(r.state).decision, null);
  assert.equal(r.state.result, null);
  assert.equal(r.state.ending, null);
  // 指名の判定のあとは乱数を引かない（次の段階の候補は decideDraft で引く）
  const exp = D.decide({ kind: 'high', mode: 'normal', player: before.player, record: before.career.stages[before.career.stages.length - 1] }, before.rng, SHARP);
  deq(r.state.rng, exp.rng);
});

test('高校で指名 → 入団（join）：draftDecision → draftBonus → gameEnded。入団時の伸びを当てて保存する', () => {
  const before = withStats(stateAtDraft('high'), 60);
  // 60 ではライン77に届かないので、上位2能力を上げて指名される評価にする（平均 70.33、上位2 = 90 → 80.17 + 大会・学校）
  before.player.stats.contact = 90;
  before.player.stats.power = 90;
  const choice = E.step(before, { type: 'draft' }, SHARP).state;
  assert.equal(choice.phase, 'draftChoice');
  assert.equal(choice.pending.drafted, true);
  const rank = choice.pending.rank;
  const r = E.step(choice, { type: 'decideDraft', choice: 'join' }, SHARP);
  deq(types(r.events), ['draftDecision', 'draftBonus', 'gameEnded']);
  deq(r.events[0], { type: 'draftDecision', kind: 'high', choice: 'join', drafted: true, rank, auto: false, year: 3 });
  const bonus = r.events[1];
  assert.equal(bonus.rank, rank);
  assert.equal(bonus.amount, C.draft.joinBonusByRank[rank - 1]);
  assert.equal(bonus.mult, 1);
  deq(r.state.player.stats, expectedJoinStats(choice.player, rank, 'normal', SHARP));
  deq(bonus.halved, ['contact', 'power'].filter(() => !choice.player.abilities.some((a) => a.id === 'limitless')));
  assert.ok(Math.abs(bonus.overallBefore - D.overall(choice.player.stats)) < EPS);
  assert.ok(Math.abs(bonus.overallAfter - D.overall(r.state.player.stats)) < EPS);
  deq(r.events[2], { type: 'gameEnded', ending: 'joined', saved: true, route: 'high', drafted: true, draftRank: rank, reason: 'joined', release: null });
  // state：result（SavedPlayer）と ending
  const s = r.state;
  assert.equal(s.phase, 'result');
  assert.equal(s.pending, null);
  assert.equal(lastDraft(s).decision, 'join');
  deq(s.ending, {
    type: 'joined', reason: 'joined', release: null, saved: true, stage: 'high', route: 'high', drafted: true, draftRank: rank, draftAge: 18,
    joinBonus: C.draft.joinBonusByRank[rank - 1], joinGrowth: C.draft.joinBonusByRank[rank - 1], overall: D.overall(s.player.stats), refused: [],
  });
  const saved = s.result;
  deq(saved, E.toSavedPlayer(s));
  assert.equal(saved.drafted, true);
  assert.equal(saved.route, 'high');
  assert.equal(saved.draftRank, rank);
  assert.equal(saved.draftAge, 18);
  assert.equal(saved.potentialAdjust, C.teammates.potentialAdjust.high);
  assert.ok(!('team' in saved), 'D-057');
  deq(saved.career.find((c) => c.stage === 'high').draft.decision, 'join');
  // 保存する能力・総合は伸びたあと（小数第2位に丸める）
  for (const k of Object.keys(saved.stats)) assert.equal(saved.stats[k], core.save.round(s.player.stats[k]));
  // 高卒で入団した選手は継承率 +5%（D-054 の「高卒で入団」）
  assert.equal(core.teammates.toEntry(saved, { kind: 'batter', position: 'first' }).highSchoolDrafted, true);
  // 保存データとして読める
  deq(Dopa.save.addPlayer(Dopa.save.emptyStore(), saved).store.players[0], saved);
});

test('高校で指名 → 拒否（refuse）：伸びずに routeDecided（reason refused）→ 次の段階の進学先。進む先は総合で決まる', () => {
  // 総合50ちょうどでも指名されるように、2つ目は高校のラインだけ下げた config で確かめる
  const LOW = Dopa.createConfig({ draft: { logisticScale: 1e-9, lines: { high: 40 } } });
  for (const [v, next, config] of [[95, 'university', SHARP], [50, 'university', LOW]]) {
    const before = withStats(stateAtDraft('high', { config }), v);
    const choice = E.step(before, { type: 'draft' }, config).state;
    assert.equal(choice.pending.drafted, true, String(v));
    assert.equal(choice.pending.nextRoute, next);
    const r = E.step(choice, { type: 'decideDraft', choice: 'refuse' }, config);
    deq(types(r.events), ['draftDecision', 'routeDecided']);
    deq(r.events[0], { type: 'draftDecision', kind: 'high', choice: 'refuse', drafted: true, rank: choice.pending.rank, auto: false, year: 3 });
    deq(r.events[1], { type: 'routeDecided', from: 'high', next, overall: D.overall(choice.player.stats), threshold: 50, reason: 'refused' });
    assert.equal(r.state.phase, 'school');
    assert.equal(r.state.pending.stage, next);
    deq(r.state.player, choice.player, '拒否したら伸びない');
    assert.equal(lastDraft(r.state).decision, 'refuse');
    assert.equal(r.state.result, null);
    assert.equal(r.state.ending, null);
    // 次の段階の候補は選択の前の乱数で引く
    const offers = core.school.rollOffers({ stage: next, overall: D.overall(choice.player.stats) }, choice.rng, config);
    deq(r.state.pending.offers, offers.offers);
    deq(r.state.rng, offers.rng);
  }
});

test('高校で指名 → 拒否して、総合50未満なら高卒社会人へ（拒否でも進む先の決まり方は同じ）', () => {
  // 総合50未満でも指名されるように、高校のラインだけ下げた config で確かめる
  const LOW = Dopa.createConfig({ draft: { logisticScale: 1e-9, lines: { high: 40 } } });
  const before = withStats(stateAtDraft('high', { config: LOW }), 45);
  const choice = E.step(before, { type: 'draft' }, LOW).state;
  assert.equal(choice.pending.drafted, true);
  assert.equal(choice.pending.nextRoute, 'workHigh');
  const r = E.step(choice, { type: 'decideDraft', choice: 'refuse' }, LOW);
  deq(r.events[1], { type: 'routeDecided', from: 'high', next: 'workHigh', overall: 45, threshold: 50, reason: 'refused' });
  assert.equal(r.state.pending.stage, 'workHigh');
});

test('高校で指名漏れ → やめる（retire）：draftDecision → gameEnded（retired）。保存しない（D-053・D-054）', () => {
  const before = withStats(stateAtDraft('high'), 55);
  const choice = E.step(before, { type: 'draft' }, SHARP).state;
  deq(choice.pending, {
    type: 'decideDraft', kind: 'high', drafted: false, rank: null, options: ['retire', 'continue'],
    nextRoute: 'university', overall: 55, threshold: 50, joinBonus: null, joinGrowth: null, nextYear: null, release: null,
  });
  const r = E.step(choice, { type: 'decideDraft', choice: 'retire' }, SHARP);
  deq(types(r.events), ['draftDecision', 'gameEnded']);
  deq(r.events[0], { type: 'draftDecision', kind: 'high', choice: 'retire', drafted: false, rank: null, auto: false, year: 3 });
  deq(r.events[1], { type: 'gameEnded', ending: 'retired', saved: false, route: 'high', drafted: false, draftRank: null, reason: 'quit', release: null });
  const s = r.state;
  assert.equal(s.phase, 'result');
  assert.equal(s.result, null);
  assert.equal(E.toSavedPlayer(s), null);
  deq(s.player, choice.player);
  deq(s.rng, choice.rng, 'やめるときは乱数を引かない');
  deq(s.ending, { type: 'retired', reason: 'quit', release: null, saved: false, stage: 'high', route: 'high', drafted: false, draftRank: null, draftAge: 18, joinBonus: null, joinGrowth: null, overall: 55, refused: [] });
  assert.equal(lastDraft(s).decision, 'retire');
});

test('高校で指名漏れ → 進む（continue）：routeDecided（reason undrafted）。総合50以上は大学、未満は高卒社会人', () => {
  for (const [v, next] of [[50, 'university'], [49.99, 'workHigh']]) {
    const choice = E.step(withStats(stateAtDraft('high'), v), { type: 'draft' }, SHARP).state;
    assert.equal(choice.pending.drafted, false);
    assert.equal(choice.pending.nextRoute, next);
    const r = E.step(choice, { type: 'decideDraft', choice: 'continue' }, SHARP);
    deq(types(r.events), ['draftDecision', 'routeDecided']);
    deq(r.events[1], { type: 'routeDecided', from: 'high', next, overall: v, threshold: 50, reason: 'undrafted' });
    assert.equal(r.state.phase, 'school');
    assert.equal(r.state.pending.stage, next);
    assert.equal(lastDraft(r.state).decision, 'continue');
  }
});

test('options にない選択は BAD_ACTION（指名なのに retire・continue、指名漏れなのに join・refuse）。state は変わらない', () => {
  const picked = E.step(withStats(stateAtDraft('high'), 95), { type: 'draft' }, SHARP).state;
  const missed = E.step(withStats(stateAtDraft('high'), 55), { type: 'draft' }, SHARP).state;
  for (const [st, bad] of [[picked, ['retire', 'continue', 'auto', '', null, undefined]], [missed, ['join', 'refuse', 'x']]]) {
    const before = JSON.stringify(st);
    for (const c of bad) assert.equal(codeOf(() => E.step(st, { type: 'decideDraft', choice: c }, SHARP)), 'BAD_ACTION', String(c));
    assert.equal(JSON.stringify(st), before);
  }
});

// ---------------------------------------------------------------------------
// 大学・社会人のドラフト
// ---------------------------------------------------------------------------

test('大学のドラフト：指名でも指名漏れでも、進む先は大卒社会人（threshold は null）', () => {
  const picked = E.step(withStats(stateAtDraft('university'), 95), { type: 'draft' }, SHARP).state;
  assert.equal(picked.phase, 'draftChoice');
  deq(picked.pending.options, ['join', 'refuse']);
  assert.equal(picked.pending.nextRoute, 'workUniv');
  assert.equal(picked.pending.threshold, null);
  const r = E.step(picked, { type: 'decideDraft', choice: 'refuse' }, SHARP);
  deq(r.events[1], { type: 'routeDecided', from: 'university', next: 'workUniv', overall: 95, threshold: null, reason: 'refused' });
  const missed = E.step(withStats(stateAtDraft('university'), 55), { type: 'draft' }, SHARP).state;
  deq(missed.pending.options, ['retire', 'continue']);
  assert.equal(missed.pending.nextRoute, 'workUniv');
  const r2 = E.step(missed, { type: 'decideDraft', choice: 'continue' }, SHARP);
  assert.equal(r2.events[1].reason, 'undrafted');
  assert.equal(r2.state.pending.stage, 'workUniv');
});

test('社会人の最後のドラフト：選択なし。指名なら自動で入団（draftBonus あり）、指名漏れなら自動で引退（D-053、M9 の reason lastDraft）', () => {
  for (const kind of ['workHigh', 'workUniv']) {
    const before = withStats(stateAtDraft(kind), 95);
    const fy = C.timeline.stages[kind].spins;
    deq(before.pending, { type: 'draft', kind, age: D.ageAt(kind, fy, C), year: fy, final: true }, kind);
    const r = E.step(before, { type: 'draft' }, SHARP);
    deq(types(r.events), ['draft', 'draftDecision', 'draftBonus', 'gameEnded'], kind);
    const rank = r.events[0].rank;
    assert.ok(rank >= 1 && rank <= 6);
    deq(r.events[1], { type: 'draftDecision', kind, choice: 'join', drafted: true, rank, auto: true, year: fy });
    deq(r.events[3], { type: 'gameEnded', ending: 'joined', saved: true, route: kind, drafted: true, draftRank: rank, reason: 'joined', release: null });
    assert.equal(r.state.result.draftAge, D.ageAt(kind, fy, C));
    assert.equal(r.state.result.potentialAdjust, D.potentialAdjust(kind, 'normal', D.ageAt(kind, fy, C), C));
    assert.equal(r.state.phase, 'result');
    assert.equal(r.state.result.route, kind);
    assert.equal(lastDraft(r.state).decision, 'join');
    deq(r.state.player.stats, expectedJoinStats(before.player, rank, 'normal', SHARP));

    const low = withStats(stateAtDraft(kind), 30);
    const r2 = E.step(low, { type: 'draft' }, SHARP);
    deq(types(r2.events), ['draft', 'draftDecision', 'gameEnded'], kind);
    deq(r2.events[1], { type: 'draftDecision', kind, choice: 'retire', drafted: false, rank: null, auto: true, year: fy });
    deq(r2.events[2], { type: 'gameEnded', ending: 'retired', saved: false, route: kind, drafted: false, draftRank: null, reason: 'lastDraft', release: null });
    assert.equal(r2.state.ending.reason, 'lastDraft');
    assert.equal(Dopa.view.endingLabel(r2.state.ending), '指名されず引退');
    assert.equal(r2.state.result, null, '社会人で指名漏れは保存しない');
    assert.equal(r2.state.ending.type, 'retired');
    assert.equal(r2.state.ending.stage, kind);
    assert.equal(lastDraft(r2.state).decision, 'retire');
    deq(r2.state.rng, D.decide({ kind, mode: 'normal', player: low.player, record: low.career.stages[low.career.stages.length - 1], year: fy }, low.rng, SHARP).rng);
  }
});

test('拒否してあとで入団：ending.refused に残り、保存データの経歴に refuse。高卒扱いにしない（継承率・伸びしろ補正）', () => {
  let s = withStats(stateAtDraft('high'), 95);
  s = E.step(s, { type: 'draft' }, SHARP).state;
  const highRank = s.pending.rank;
  s = E.step(s, { type: 'decideDraft', choice: 'refuse' }, SHARP).state;
  for (let i = 0; s.phase !== 'draft'; i++) {
    if (i > 50) throw new Error('大学のドラフトに届かない');
    s = E.step(s, SIM.autoAction(s, { policy: 'smart' }, SHARP), SHARP).state;
  }
  assert.equal(s.pending.kind, 'university');
  s = E.step(s, { type: 'draft' }, SHARP).state;
  assert.equal(s.pending.drafted, true);
  s = E.step(s, { type: 'decideDraft', choice: 'join' }, SHARP).state;
  deq(s.ending.refused, [{ kind: 'high', rank: highRank }]);
  const saved = s.result;
  assert.equal(saved.route, 'university');
  assert.equal(saved.draftAge, 22);
  assert.equal(saved.potentialAdjust, C.teammates.potentialAdjust.university);
  deq(saved.career.filter((c) => c.draft).map((c) => [c.draft.kind, c.draft.drafted, c.draft.decision]), [['high', true, 'refuse'], ['university', true, 'join']]);
  assert.equal(core.teammates.toEntry(saved, { kind: 'batter', position: 'first' }).highSchoolDrafted, false, '高校で拒否して大学で入団した選手は高卒扱いにしない');
  assert.equal(core.teammates.inheritProb({ position: 'first' }, core.teammates.toEntry(saved, { kind: 'batter', position: 'first' })), C.teammates.inherit.baseProb);
});

// ---------------------------------------------------------------------------
// 入団時の伸び（D-056）とモード
// ---------------------------------------------------------------------------

test('入団時の伸び：接待・超接待はモードの成長の補正と上限がかかる', () => {
  for (const mode of ['easy', 'veryEasy']) {
    const before = withStats(stateAtDraft('high', { mode }), 70);
    before.player.stats.contact = C.modes[mode].statCap - 0.5; // 上限で切られる能力
    const choice = E.step(before, { type: 'draft' }, SHARP).state;
    assert.equal(choice.pending.drafted, true, mode);
    const rank = choice.pending.rank;
    const r = E.step(choice, { type: 'decideDraft', choice: 'join' }, SHARP);
    const b = r.events.find((e) => e.type === 'draftBonus');
    assert.equal(b.mult, C.modes[mode].growthMult);
    assert.ok(Math.abs(b.growth - C.draft.joinBonusByRank[rank - 1] * C.modes[mode].growthMult) < EPS);
    deq(r.state.player.stats, expectedJoinStats(choice.player, rank, mode, SHARP), mode);
    assert.ok(b.capped.includes('contact'), mode);
    assert.equal(r.state.player.stats.contact, C.modes[mode].statCap);
  }
});

test('入団時の伸びの目安（D-059）：通常・接待・超接待で pending.joinGrowth ＝ joinBonus × 倍率、draftBonus の growth と ending.joinGrowth に一致', () => {
  for (const mode of ['normal', 'easy', 'veryEasy']) {
    const before = withStats(stateAtDraft('high', { mode }), 90);
    const choice = E.step(before, { type: 'draft' }, SHARP).state;
    const p = choice.pending;
    assert.equal(p.drafted, true, mode);
    assert.equal(p.joinBonus, C.draft.joinBonusByRank[p.rank - 1], mode);
    assert.equal(p.joinGrowth, p.joinBonus * C.modes[mode].growthMult, mode);
    const r = E.step(choice, { type: 'decideDraft', choice: 'join' }, SHARP);
    const b = r.events.find((e) => e.type === 'draftBonus');
    assert.equal(b.growth, p.joinGrowth, mode + '：draftBonus の growth');
    assert.equal(r.state.ending.joinGrowth, p.joinGrowth, mode + '：ending.joinGrowth');
    // 指名漏れは null（pending・ending とも）
    const miss = E.step(withStats(stateAtDraft('high', { mode }), 30), { type: 'draft' }, SHARP).state;
    assert.equal(miss.pending.drafted, false, mode);
    assert.equal(miss.pending.joinGrowth, null, mode);
    const end = E.step(miss, { type: 'decideDraft', choice: 'retire' }, SHARP).state;
    assert.equal(end.ending.joinGrowth, null, mode);
  }
});

test('入団時の伸びはドラフトの判定のあと：スカウト評価と指名順位に影響しない', () => {
  const before = withStats(stateAtDraft('high'), 95);
  const sb = E.scoutBreakdown(before, SHARP);
  const choice = E.step(before, { type: 'draft' }, SHARP);
  deq(choice.events[0].scout, sb);
  const r = E.step(choice.state, { type: 'decideDraft', choice: 'join' }, SHARP);
  deq(lastDraft(r.state).scout, sb);
  assert.equal(r.state.result.draftRank, choice.events[0].rank);
});

test('参照モード：入団時の伸びは0（draftBonus は出すが能力は変わらない）', () => {
  const before = withStats(stateAtDraft('high', { config: SHARP_REF }), 90);
  const choice = E.step(before, { type: 'draft' }, SHARP_REF).state;
  const r = E.step(choice, { type: 'decideDraft', choice: 'join' }, SHARP_REF);
  const b = r.events.find((e) => e.type === 'draftBonus');
  assert.equal(b.amount, 0);
  deq(r.state.player.stats, choice.player.stats);
  assert.equal(r.state.ending.joinBonus, 0);
  assert.equal(r.state.ending.joinGrowth, 0);
});

// ---------------------------------------------------------------------------
// 通しのプレイ（本番の config）：育成・球団が出ない、random で4つの選択をすべて通る、JSON の写しから続けられる
// ---------------------------------------------------------------------------

test('通しのプレイ：順位は1〜6だけ（育成なし）、球団なし。random で4つの選択と社会人の自動の入団・引退がすべて出る', () => {
  const seen = {};
  for (let seed = 1; seed <= 600; seed++) {
    const policy = seed % 2 ? 'random' : 'smart';
    const { state } = SIM.playOne({ seed, policy, mode: ['normal', 'easy', 'veryEasy'][seed % 3] });
    for (const r of state.career.stages) {
      if (!r.draft) continue;
      const d = r.draft;
      assert.ok(!('team' in d));
      if (d.drafted) assert.ok(Number.isInteger(d.rank) && d.rank >= 1 && d.rank <= 6, 'seed ' + seed);
      else assert.equal(d.rank, null);
      const key = (D.hasChoice(d.kind) ? 'choice:' : 'auto:') + d.decision;
      seen[key] = (seen[key] || 0) + 1;
      if (policy === 'smart') assert.ok(d.decision !== 'refuse' && d.decision !== 'retire' || !D.hasChoice(d.kind), 'smart は入団・進むだけ');
    }
    if (state.result) {
      assert.ok(!('team' in state.result));
      assert.equal(state.result.drafted, true);
    }
  }
  for (const k of ['choice:join', 'choice:refuse', 'choice:retire', 'choice:continue', 'auto:join', 'auto:retire']) assert.ok(seen[k] > 0, k + ': ' + JSON.stringify(seen));
});

test('JSON で写した draftChoice の state から続けても同じ結果（4つの選択とも）', () => {
  const picked = E.step(withStats(stateAtDraft('high'), 95), { type: 'draft' }, SHARP).state;
  const missed = E.step(withStats(stateAtDraft('high'), 55), { type: 'draft' }, SHARP).state;
  for (const [st, c] of [[picked, 'join'], [picked, 'refuse'], [missed, 'retire'], [missed, 'continue']]) {
    const a = E.step(st, { type: 'decideDraft', choice: c }, SHARP);
    const b = E.step(JSON.parse(JSON.stringify(st)), { type: 'decideDraft', choice: c }, SHARP);
    deq(a, b, c);
    deq(JSON.parse(JSON.stringify(a.state)), a.state, c + '：JSON で写せる');
  }
});

test('Dopa.sim.autoAction の decideDraft：smart は指名なら join・指名漏れなら continue、random は options から', () => {
  const picked = E.step(withStats(stateAtDraft('high'), 95), { type: 'draft' }, SHARP).state;
  const missed = E.step(withStats(stateAtDraft('high'), 55), { type: 'draft' }, SHARP).state;
  deq(SIM.autoAction(picked, { policy: 'smart' }), { type: 'decideDraft', choice: 'join' });
  deq(SIM.autoAction(missed, { policy: 'smart' }), { type: 'decideDraft', choice: 'continue' });
  deq(SIM.autoAction(missed, {}), { type: 'decideDraft', choice: 'continue' }, '既定は smart');
  // random：同じ state なら同じ選択、state の乱数は進めない。いろいろな state で両方が出る
  const got = { join: 0, refuse: 0, retire: 0, continue: 0 };
  for (let k = 0; k < 40; k++) {
    for (const st of [picked, missed]) {
      const s = Object.assign({}, st, { rng: core.rng.create(1000 + k) });
      const a = SIM.autoAction(s, { policy: 'random' });
      deq(SIM.autoAction(s, { policy: 'random' }), a);
      assert.ok(s.pending.options.includes(a.choice));
      got[a.choice]++;
    }
  }
  for (const c of Object.keys(got)) assert.ok(got[c] > 0, c);
});
