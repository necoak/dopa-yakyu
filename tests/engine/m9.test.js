'use strict';
// T-910（M9）：立場（レギュラー・ベンチ入り・ベンチ外）、高卒社会人の5年と毎年のドラフト、戦力外、保存と表示の補助
// 企画書：「レギュラーとベンチ入り」「進路とドラフト」「戦力外（社会人）」「社会人ルートが有利になりすぎない仕掛け」
// 決定：D-074（立場は3つ。小学も判定）、D-075（高卒社会人は最長5年、3〜5年目に毎年ドラフト）、
//       D-076（戦力外）、D-077（年齢ごとのライン・伸びしろ補正）、D-078（値と表示）
// docs/api.md 4節（Career.role・YearRecord.role/release・StageRecord.drafts・Ending.reason/release）、
//   6節（draft の pending の year・final、draftChoice の nextRoute null・nextYear・release）、
//   7節（乱数の順番、社会人の年の終わり）、8節（regularCheck・tournament・releaseCheck・gameEnded）、
//   9節（roleChances・releaseThreshold・draftChance の age）、10節（roleLabel・endingLabel）、11節（roles・drafts）、14節（extra）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');
const { withM14Values } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const R = Dopa.createConfig(Dopa.configPatches.reference);
const core = Dopa.core;
const E = Dopa.engine;
const SIM = Dopa.sim;
const SC = core.school;
const T = core.tournament;
const D = core.draft;
const SHARP = Dopa.createConfig({ draft: { logisticScale: 1e-9 } });
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);
const EPS = 1e-12;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, (msg || '') + ' ' + a + ' / ' + b);
const logistic = (ov, base, scale) => 1 / (1 + Math.exp(-(ov - base) / (scale || C.schools.regularLogisticScale)));

// ---------------------------------------------------------------------------
// 立場の確率と判定（D-074）
// ---------------------------------------------------------------------------

test('roleChances：レギュラー → ベンチ入り（基準−8、外れたときの条件付き）→ ベンチ外。和は1', () => {
  assert.equal(C.schools.benchOffset, -8);
  assert.equal(C.schools.regularBase.elementary, 15);
  // M15（Y2、D-168 (2)）：小学は段階ごとの基準・幅・ベンチ入りの加減（regularBaseByYear など）を使う。
  // M14 までの値（基準15・幅3・−8）は withM14 の config で確かめる（M15 の値は m15-t1501.test.js）
  const M14C = withM14Values(C);
  const cases = [['public', 'junior', C], ['elite', 'high', C], ['public', 'university', C], ['kids', 'elementary', M14C], ['public', 'workHigh', C]];
  for (const [type, stage, cf] of cases) {
    const base = SC.regularBase(type, stage, cf);
    if (stage === 'elementary') assert.equal(base, 15);
    assert.equal(SC.benchBase(type, stage, cf), base + C.schools.benchOffset, type + ' ' + stage);
    for (const ov of [0, base - 10, base - 8, base, base + 5, 100]) {
      const rc = SC.roleChances(ov, type, stage, cf);
      deq(Object.keys(rc), ['regular', 'bench', 'out']);
      near(rc.regular, logistic(ov, base), 'regular');
      near(rc.regular, SC.regularChance(ov, type, stage, cf));
      near(rc.bench, (1 - rc.regular) * logistic(ov, base - 8), 'bench');
      near(rc.regular + rc.bench + rc.out, 1, 'sum');
      assert.ok(rc.out >= 0);
    }
    // 基準ちょうどでレギュラー50%、ベンチ入りの基準ちょうどならベンチ入りの判定が50%
    near(SC.roleChances(base, type, stage, cf).regular, 0.5);
    near(SC.benchChance(base - 8, type, stage, cf), 0.5);
  }
  // 確定の学校（新設・貧乏）はレギュラー確定
  for (const type of ['rising', 'poor']) deq(SC.roleChances(10, type, 'high'), { regular: 1, bench: 0, out: 0 });
  // 公開の関数と同じ（docs/api.md 9節）
  deq(E.roleChances(40, 'elite', 'high'), SC.roleChances(40, 'elite', 'high'));
  // 参照モードはベンチ入りがない（M8 と同じ前提）。小学は確定
  assert.equal(R.schools.benchOffset, null);
  assert.equal(SC.benchBase('public', 'high', R), null);
  assert.equal(SC.roleChances(40, 'public', 'high', R).bench, 0);
  deq(SC.roleChances(0, 'kids', 'elementary', R), { regular: 1, bench: 0, out: 0 });
});

test('立場の判定：乱数はレギュラー → ベンチ入りの順に1つずつ。レギュラーは卒業まで外れない、ベンチ入り・ベンチ外は毎年', () => {
  const seen = { regular: 0, bench: 0, out: 0 };
  for (let seed = 1; seed <= 400; seed++) {
    const rng = core.rng.create(seed);
    const input = { schoolType: 'elite', stage: 'high', year: 1 + (seed % 3), overall: 40 + (seed % 25), regular: false };
    const res = SC.rollRole(input, rng);
    const r = core.rng.stream(rng);
    const chance = SC.regularChance(input.overall, 'elite', 'high');
    const f1 = r.float();
    let role = 'regular';
    let bChance = null;
    let bSuccess = null;
    if (!(f1 < chance)) {
      bChance = SC.benchChance(input.overall, 'elite', 'high');
      bSuccess = r.float() < bChance;
      role = bSuccess ? 'bench' : 'out';
    }
    assert.equal(res.role, role, 'seed ' + seed);
    assert.equal(res.regular, role === 'regular');
    deq(res.event, { type: 'regularCheck', chance, success: role === 'regular', guaranteed: false, role, benchChance: bChance, benchSuccess: bSuccess });
    deq(res.rng, r.state(), '外れたときだけ2つ目の乱数');
    seen[role]++;
    // 前の年までにレギュラーなら判定しない（乱数を引かない）
    const kept = SC.rollRole(Object.assign({}, input, { regular: true }), rng);
    deq([kept.role, kept.event, kept.rng], ['regular', null, rng]);
    // 参照モード：ベンチ入りの判定がないので、乱数は1つだけで、外れたらベンチ外
    const ref = SC.rollRole(input, rng, R);
    const r2 = core.rng.stream(rng);
    const ok = r2.float() < SC.regularChance(input.overall, 'elite', 'high', R);
    assert.equal(ref.role, ok ? 'regular' : 'out');
    assert.equal(ref.event.benchChance, null);
    deq(ref.rng, r2.state());
  }
  for (const k of Object.keys(seen)) assert.ok(seen[k] > 10, JSON.stringify(seen));
});

test('通しのプレイで：レギュラーは段階の終わりまで続き、ベンチ入り・ベンチ外は毎年判定し直す。小学も判定する', () => {
  let benchThenRegular = 0;
  let outThenBench = 0;
  let kidsJudged = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const { state } = SIM.playOne({ seed, policy: seed % 2 ? 'random' : 'smart' });
    for (const r of state.career.stages) {
      let wasRegular = false;
      r.years.forEach((y, i) => {
        if (wasRegular) assert.equal(y.role, 'regular', 'seed ' + seed + ' ' + r.stage);
        if (y.role === 'regular') wasRegular = true;
        if (i > 0 && r.years[i - 1].role === 'bench' && y.role === 'regular') benchThenRegular++;
        if (i > 0 && r.years[i - 1].role === 'out' && y.role === 'bench') outThenBench++;
      });
      if (r.stage === 'elementary' && r.years[0].role !== 'regular') kidsJudged++;
      const first = r.years.findIndex((y) => y.role === 'regular');
      assert.equal(r.regularYear, first < 0 ? null : first + 1);
    }
  }
  assert.ok(benchThenRegular > 0, 'ベンチ入りの翌年にレギュラー');
  assert.ok(outThenBench > 0, 'ベンチ外の翌年にベンチ入り');
  assert.ok(kidsJudged > 0, '小学でもレギュラーでない年がある');
});

test('練習の倍率と大会の出場：3つの立場 × 学校の種類（ベンチ外は出られない）', () => {
  for (const type of ['public', 'elite', 'rising', 'poor', 'kids']) {
    const t = C.schools.types[type];
    assert.equal(SC.practiceMult({ schoolType: type, role: 'regular', luck: null }), t.growthRegular);
    assert.equal(SC.practiceMult({ schoolType: type, role: 'bench', luck: null }), t.growthBench);
    assert.equal(SC.practiceMult({ schoolType: type, role: 'out', luck: null }), t.growthOut);
  }
  assert.throws(() => SC.practiceMult({ schoolType: 'public', role: 'captain', luck: null }), /立場/);
  const stage = 'high';
  for (const role of ['regular', 'bench', 'out']) {
    const e = SC.tournamentEntry({ schoolType: 'public', stage, year: 1, role });
    deq(e, role === 'out' ? { held: true, ok: false, reason: 'notRegular' } : { held: true, ok: true, reason: null }, role);
  }
});

// ---------------------------------------------------------------------------
// ベンチ入りの大会（伸び・スカウトは半分）
// ---------------------------------------------------------------------------

test('ベンチ入りの大会：伸びとスカウト点は半分。段階の大会の実績は大会ごとの点の最大で、ベンチ入りだけでも −3 にならない', () => {
  assert.deepEqual(json(C.tournament.bench), { growthMult: 0.5, scoutMult: 0.5 });
  for (let tier = 0; tier < C.tournament.tiers.length; tier++) {
    for (const type of ['public', 'poor']) {
      const reg = T.growthFor(tier, type, 'normal', C, 'regular');
      const bench = T.growthFor(tier, type, 'normal', C, 'bench');
      near(bench.growth, reg.growth * 0.5);
      assert.equal(bench.roleMult, 0.5);
      near(T.yearScout(tier, type, 'bench'), T.yearScout(tier, type, 'regular') * 0.5);
    }
  }
  assert.throws(() => T.growthFor(1, 'public', 'normal', C, 'out'), /立場/);
  const top = C.tournament.tiers.length - 1;
  const y = (tier, role) => ({ tier, role, regular: role === 'regular' });
  // ベンチ入りで優勝、レギュラーで初戦敗退 → 大きいほう
  const years = [y(top, 'bench'), y(0, 'regular'), y(null, 'out')];
  near(T.stageScout({ bestTier: top, schoolType: 'public', years }), Math.max(T.yearScout(top, 'public', 'bench'), T.yearScout(0, 'public', 'regular')));
  // ベンチ入りの大会だけ：−3 にならない
  const benchOnly = [y(null, 'out'), y(1, 'bench')];
  near(T.stageScout({ bestTier: 1, schoolType: 'public', years: benchOnly }), T.yearScout(1, 'public', 'bench'));
  assert.notEqual(T.stageScout({ bestTier: 1, schoolType: 'public', years: benchOnly }), C.scout.noTournamentPenalty);
  // 一度も出ない：−3
  assert.equal(T.stageScout({ bestTier: -1, schoolType: 'public', years: [y(null, 'out')] }), C.scout.noTournamentPenalty);
});

test('通しのプレイ：ベンチ入りの大会は pending と event に role、event の roleMult・scout は半分の値', () => {
  let bench = 0;
  for (let seed = 1; seed <= 300 && bench < 5; seed++) {
    let s = E.newGame({ seed, now: 0 }).state;
    for (let i = 0; i < 400 && s.phase !== 'result'; i++) {
      const a = SIM.autoAction(s, {});
      const r = E.step(s, a);
      if (a.type === 'playTournament') {
        const ev = r.events[0];
        assert.equal(ev.role, s.career.role);
        assert.equal(s.pending.role, s.career.role);
        near(ev.scout, T.yearScout(ev.tier, s.career.school.type, ev.role));
        if (ev.role === 'bench') {
          bench++;
          assert.equal(ev.roleMult, C.tournament.bench.growthMult);
        } else assert.equal(ev.roleMult, 1);
      }
      s = r.state;
    }
  }
  assert.ok(bench >= 5, 'ベンチ入りの大会: ' + bench);
});

// ---------------------------------------------------------------------------
// 高卒社会人の年齢・ライン・伸びしろ補正（D-075・D-077）
// ---------------------------------------------------------------------------

test('ドラフトの年と年齢：高卒社会人は3・4・5年目（21・22・23歳）、大卒社会人は2年目（24歳）だけ', () => {
  deq(C.timeline.stages.workHigh.draftYears, [3, 4, 5]);
  assert.equal(C.timeline.stages.workHigh.spins, 5);
  deq(C.timeline.stages.workHigh.tournamentYears, [1, 2, 3, 4, 5]);
  deq(C.timeline.stages.workUniv.draftYears, [2]);
  deq(C.timeline.stages.high.draftYears, [3]);
  deq(C.timeline.stages.university.draftYears, [4]);
  deq(C.timeline.stages.junior.draftYears, []);
  deq([3, 4, 5].map((y) => D.ageAt('workHigh', y)), [21, 22, 23]);
  deq([1, 2].map((y) => D.ageAt('workUniv', y)), [23, 24]);
  assert.equal(D.ageAt('high', 3), 18);
  assert.equal(D.ageAt('university', 4), 22);
  assert.equal(D.ageAt('junior', 3), null);
});

test('年齢ごとのライン（linesByAge）と確率、伸びしろ補正（potentialAdjustByAge）', () => {
  // T-916（D-085 の P1 案B）：23歳 88 → 86。T-1503（M15 の調整、D-173 (2)）：82・86 → 85・89。T-1603（M16 の調整）：87・91
  deq(C.draft.linesByAge, { workHigh: { 22: 87, 23: 91 } });
  const shift = { normal: 0, easy: -10, veryEasy: -18 }; // 接待は T-1405 で −12 → −8（M14 の X4）、T-1503 で −8 → −10
  for (const mode of Object.keys(shift)) {
    assert.equal(D.line('workHigh', mode, 21), C.draft.lines.workHigh + shift[mode]);
    assert.equal(D.line('workHigh', mode, 22), 87 + shift[mode]);
    assert.equal(D.line('workHigh', mode, 23), 91 + shift[mode]);
    assert.equal(D.line('workHigh', mode, null), C.draft.lines.workHigh + shift[mode]);
    assert.equal(D.line('workHigh', mode), C.draft.lines.workHigh + shift[mode]);
    assert.equal(D.line('workHigh', mode, C), C.draft.lines.workHigh + shift[mode], '古い呼び方（config を3つ目に）');
    // 年齢のラインがない種類は lines のまま
    assert.equal(D.line('high', mode, 18), C.draft.lines.high + shift[mode]);
    near(D.chance(87 + shift[mode], 'workHigh', mode, 22), 0.5);
    near(E.draftChance(91 + shift[mode], 'workHigh', mode, 23), 0.5);
  }
  deq(C.teammates.potentialAdjustByAge, { workHigh: { 22: 2, 23: 1 } });
  assert.equal(D.potentialAdjust('workHigh', 'normal', 21), 3);
  assert.equal(D.potentialAdjust('workHigh', 'normal', 22), 2);
  assert.equal(D.potentialAdjust('workHigh', 'normal', 23), 1);
  assert.equal(D.potentialAdjust('workHigh', 'normal'), 3);
  assert.equal(D.potentialAdjust('university', 'normal', 22), C.teammates.potentialAdjust.university);
});

// ---------------------------------------------------------------------------
// 戦力外（D-076）
// ---------------------------------------------------------------------------

test('戦力外の基準：高卒社会人 1〜4年目 44・48・52・56、大卒社会人 1年目 60。接待 −6、超接待 −9。判定しない年は null', () => {
  deq(C.draft.release.thresholds, { workHigh: [44, 48, 52, 56], workUniv: [60] });
  deq(C.draft.release.modeShift, { normal: 0, easy: -6, veryEasy: -9 });
  for (const [mode, sh] of [['normal', 0], ['easy', -6], ['veryEasy', -9]]) {
    deq([1, 2, 3, 4].map((y) => D.releaseThreshold('workHigh', y, mode)), [44 + sh, 48 + sh, 52 + sh, 56 + sh]);
    assert.equal(D.releaseThreshold('workUniv', 1, mode), 60 + sh);
    assert.equal(E.releaseThreshold('workUniv', 1, mode), 60 + sh);
  }
  assert.equal(D.releaseThreshold('workHigh', 2), 48, 'mode を省くと補正の前');
  assert.equal(D.releaseThreshold('workHigh', 2, C), 48, 'config を3つ目に');
  for (const [stage, year] of [['workHigh', 5], ['workUniv', 2], ['high', 1], ['university', 4], ['workHigh', 0]]) assert.equal(D.releaseThreshold(stage, year, 'normal'), null, stage + year);
  // 参照モードは戦力外なし
  assert.equal(D.releaseThreshold('workHigh', 1, 'normal', R), null);
});

test('releaseCheck：基準ちょうどは残り、下回れば戦力外。年齢つき。判定しない年は null。乱数を使わない', () => {
  for (const mode of ['normal', 'easy', 'veryEasy']) {
    for (const [stage, year] of [['workHigh', 1], ['workHigh', 3], ['workHigh', 4], ['workUniv', 1]]) {
      const th = D.releaseThreshold(stage, year, mode);
      deq(D.releaseCheck({ stage, year, overall: th, mode }), { stage, year, age: D.ageAt(stage, year), overall: th, threshold: th, released: false });
      assert.equal(D.releaseCheck({ stage, year, overall: th - 0.01, mode }).released, true);
    }
    assert.equal(D.releaseCheck({ stage: 'workHigh', year: 5, overall: 0, mode }), null);
    assert.equal(D.releaseCheck({ stage: 'workUniv', year: 2, overall: 0, mode }), null);
  }
  assert.equal(D.releaseCheck({ stage: 'workHigh', year: 1, overall: 30, mode: 'normal' }).age, 19);
});

// ---------------------------------------------------------------------------
// 通しの流れ：高卒社会人の途中のドラフト、続ける・やめる、戦力外（SHARP：ライン以上なら必ず指名）
// ---------------------------------------------------------------------------

function withStats(state, v) {
  const s = JSON.parse(JSON.stringify(state));
  for (const k of Object.keys(s.player.stats)) s.player.stats[k] = v;
  return s;
}

// 高卒社会人（または大卒社会人）の段階の、year 年目の phase（'spin' か 'draft'）まで進める。
// 高校のドラフトは指名されないように能力を下げて社会人へ。社会人のあいだは能力を keep にそろえる
function stateInWork(kind, year, phase, opts) {
  const o = opts || {};
  const config = o.config || SHARP;
  const keep = o.keep === undefined ? 62 : o.keep;
  const autoOpts = { mode: o.mode || 'normal', policy: 'smart', position: 'short' };
  let s = E.newGame({ seed: o.seed || 31, now: 0 }, config).state;
  for (let i = 0; i < 400; i++) {
    const c = s.career;
    if (c && c.stage === kind && c.year === year && s.phase === phase) return s;
    if (s.phase === 'result') throw new Error(kind + ' ' + year + '年目に届きません');
    if (c && c.stage === kind) s = withStats(s, keep);
    else if (s.phase === 'draft') s = withStats(s, kind === 'workHigh' ? 30 : 55);
    let a = SIM.autoAction(s, autoOpts, config);
    if (a.type === 'decideDraft') a = { type: 'decideDraft', choice: s.pending.options[1] };
    s = E.step(s, a, config).state;
  }
  throw new Error('終わらない');
}

const lastRec = (s) => s.career.stages[s.career.stages.length - 1];
const types = (events) => events.map((e) => e.type);

test('高卒社会人3年目（21歳）で指名：自動で入団。stageEnded は出さず、draftAge 21・ライン80（T-1603。T-1503 は78、その前は75）・伸びしろ +3', () => {
  const before = withStats(stateInWork('workHigh', 3, 'draft'), 95);
  deq(before.pending, { type: 'draft', kind: 'workHigh', age: 21, year: 3, final: false });
  const r = E.step(before, { type: 'draft' }, SHARP);
  deq(types(r.events), ['draft', 'draftDecision', 'draftBonus', 'gameEnded']);
  assert.equal(r.events[0].year, 3);
  assert.equal(r.events[0].age, 21);
  assert.equal(r.events[0].line, 80);
  assert.equal(r.events[1].year, 3);
  assert.equal(r.state.ending.reason, 'joined');
  assert.equal(r.state.ending.draftAge, 21);
  assert.equal(r.state.result.draftAge, 21);
  assert.equal(r.state.result.potentialAdjust, 3);
  // 段階の記録：3年分、drafts は1つ
  const rec = lastRec(r.state);
  assert.equal(rec.years.length, 3);
  assert.equal(rec.drafts.length, 1);
  deq(rec.drafts[0], rec.draft);
  assert.equal(Dopa.view.endingLabel(r.state.ending), '入団');
});

test('高卒社会人3年目で指名漏れ：戦力外の判定に残れば「やめる・続ける」。続けると同じ段階の4年目、4年目は22歳・ライン87（T-1603。T-1503 は85、その前は82）', () => {
  const before = withStats(stateInWork('workHigh', 3, 'draft'), 60);
  const r = E.step(before, { type: 'draft' }, SHARP);
  deq(types(r.events), ['draft', 'releaseCheck']);
  const rc = D.releaseCheck({ stage: 'workHigh', year: 3, overall: 60, mode: 'normal' });
  deq(r.events[1], Object.assign({ type: 'releaseCheck' }, rc));
  assert.equal(r.state.phase, 'draftChoice');
  deq(r.state.pending, D.continuePending(lastRec(r.state).draft, 60, rc));
  assert.equal(r.state.pending.nextYear, 4);
  assert.equal(r.state.pending.nextRoute, null);
  deq(r.state.pending.options, ['retire', 'continue']);
  deq(lastRec(r.state).years[2].release, rc, 'その年の YearRecord.release');
  deq(r.state.rng, D.decide({ kind: 'workHigh', mode: 'normal', player: before.player, record: lastRec(before), year: 3, age: 21 }, before.rng, SHARP).rng, '戦力外の判定は乱数を引かない');

  // 続ける：同じ段階の4年目（routeDecided は出さない）
  const cont = E.step(r.state, { type: 'decideDraft', choice: 'continue' }, SHARP);
  deq(types(cont.events).slice(0, 2), ['draftDecision', 'yearStarted']);
  deq(cont.events[0], { type: 'draftDecision', kind: 'workHigh', choice: 'continue', drafted: false, rank: null, auto: false, year: 3 });
  assert.ok(!types(cont.events).includes('routeDecided'));
  assert.equal(cont.state.career.stage, 'workHigh');
  assert.equal(cont.state.career.year, 4);
  assert.equal(lastRec(cont.state).draft.decision, 'continue');

  // 4年目のドラフト：22歳・ライン87（T-1603。T-1503 は85、その前は82）。指名なら伸びしろ +2
  const y4 = withStats(stateInWork('workHigh', 4, 'draft'), 95);
  deq(y4.pending, { type: 'draft', kind: 'workHigh', age: 22, year: 4, final: false });
  const j4 = E.step(y4, { type: 'draft' }, SHARP);
  assert.equal(j4.events[0].line, 87);
  assert.equal(j4.state.result.draftAge, 22);
  assert.equal(j4.state.result.potentialAdjust, 2);
  const rec4 = lastRec(j4.state);
  deq(rec4.drafts.map((d) => [d.year, d.age, d.drafted, d.decision]), [[3, 21, false, 'continue'], [4, 22, true, 'join']]);
  // 保存データの経歴にも drafts（形は SavedPlayer のまま読める）
  const savedEntry = j4.state.result.career.find((e) => e.stage === 'workHigh');
  deq(savedEntry.drafts.map((d) => [d.year, d.age, d.decision]), [[3, 21, 'continue'], [4, 22, 'join']]);
  deq(Dopa.save.addPlayer(Dopa.save.emptyStore(), j4.state.result).store.players[0], j4.state.result);

  // 5年目（最後）のドラフト：23歳・ライン91（T-916 で86、T-1503 で89、T-1603 で91）。指名なら伸びしろ +1、指名漏れなら「指名されず引退」
  const y5 = withStats(stateInWork('workHigh', 5, 'draft'), 95);
  deq(y5.pending, { type: 'draft', kind: 'workHigh', age: 23, year: 5, final: true });
  const j5 = E.step(y5, { type: 'draft' }, SHARP);
  assert.equal(j5.events[0].line, 91);
  assert.equal(j5.state.result.potentialAdjust, 1);
  assert.equal(lastRec(j5.state).drafts.length, 3);
  const m5 = E.step(withStats(y5, 60), { type: 'draft' }, SHARP);
  deq(types(m5.events), ['draft', 'draftDecision', 'gameEnded'], '最後の年は戦力外の判定をしない');
  assert.equal(m5.state.ending.reason, 'lastDraft');
});

test('高卒社会人3年目の指名漏れのあと「やめる」：stageEnded → gameEnded（reason quit）。保存しない', () => {
  const choice = E.step(withStats(stateInWork('workHigh', 3, 'draft'), 60), { type: 'draft' }, SHARP).state;
  const r = E.step(choice, { type: 'decideDraft', choice: 'retire' }, SHARP);
  deq(types(r.events), ['draftDecision', 'stageEnded', 'gameEnded']);
  assert.equal(r.events[1].stage, 'workHigh');
  deq(r.events[2], { type: 'gameEnded', ending: 'retired', saved: false, route: 'workHigh', drafted: false, draftRank: null, reason: 'quit', release: null });
  assert.equal(r.state.result, null);
  assert.equal(r.state.ending.reason, 'quit');
  assert.equal(r.state.ending.draftAge, 21);
  assert.equal(Dopa.view.endingLabel(r.state.ending), '引退を選んだ');
  assert.notEqual(lastRec(r.state).tournamentScout, null, '段階の記録を確定する');
});

test('高卒社会人3年目の指名漏れで戦力外：releaseCheck → 自動の引退 → stageEnded → gameEnded（reason released）。基準ちょうどは残る', () => {
  const at = stateInWork('workHigh', 3, 'draft');
  const th = D.releaseThreshold('workHigh', 3, 'normal');
  const kept = E.step(withStats(at, th), { type: 'draft' }, SHARP);
  assert.equal(kept.state.phase, 'draftChoice', '基準ちょうどは残る');
  const before = withStats(at, th - 0.5);
  const r = E.step(before, { type: 'draft' }, SHARP);
  deq(types(r.events), ['draft', 'releaseCheck', 'draftDecision', 'stageEnded', 'gameEnded']);
  const rc = D.releaseCheck({ stage: 'workHigh', year: 3, overall: th - 0.5, mode: 'normal' });
  assert.equal(rc.released, true);
  deq(r.events[2], { type: 'draftDecision', kind: 'workHigh', choice: 'retire', drafted: false, rank: null, auto: true, year: 3 });
  deq(r.events[4], { type: 'gameEnded', ending: 'retired', saved: false, route: 'workHigh', drafted: false, draftRank: null, reason: 'released', release: rc });
  deq(r.state.ending.release, rc);
  assert.equal(r.state.result, null);
  assert.equal(Dopa.view.endingLabel(r.state.ending), '退団して引退'); // M11（T-1103、V7・D-111）
});

test('ドラフトのない年の戦力外：高卒社会人1年目・大卒社会人1年目。route は前のドラフト。接待は基準が下がる', () => {
  for (const [kind, prev] of [['workHigh', 'high'], ['workUniv', 'university']]) {
    // 1年目のスピンの前の state で能力を下げ、年の終わりまで進める
    const start = stateInWork(kind, 1, 'spin');
    let s = withStats(start, 20);
    const all = [];
    for (let i = 0; i < 5 && s.phase !== 'result' && s.career.year === 1; i++) {
      const r = E.step(s, SIM.autoAction(s, {}, SHARP), SHARP);
      all.push(...r.events);
      s = r.state;
    }
    assert.equal(s.phase, 'result', kind);
    const t = types(all);
    const i = t.indexOf('releaseCheck');
    assert.ok(i >= 0, kind);
    deq(t.slice(i), ['releaseCheck', 'stageEnded', 'gameEnded'], kind);
    const rc = all[i];
    assert.equal(rc.stage, kind);
    assert.equal(rc.year, 1);
    assert.equal(rc.threshold, D.releaseThreshold(kind, 1, 'normal'));
    assert.equal(rc.released, true);
    const end = all[all.length - 1];
    assert.equal(end.reason, 'released');
    assert.equal(end.route, prev, '最初のドラフトの前の戦力外は前の段階のドラフト');
    assert.equal(s.ending.route, prev);
    assert.equal(s.ending.stage, kind);
    assert.equal(s.ending.draftAge, C.draft.ages[prev]);
    assert.equal(lastRec(s).draft, null);
    deq(lastRec(s).drafts, []);
    assert.equal(lastRec(s).years.length, 1);
    deq(lastRec(s).years[0].release, { stage: rc.stage, year: rc.year, age: rc.age, overall: rc.overall, threshold: rc.threshold, released: true });
    assert.equal(s.career.spin, (kind === 'workHigh' ? 12 : 16) + 1);
  }
  // 残る年：releaseCheck（released: false）を出して次の年
  const ok = withStats(stateInWork('workHigh', 1, 'spin'), 70);
  let s = ok;
  const evs = [];
  while (s.career.year === 1) {
    const r = E.step(s, SIM.autoAction(s, {}, SHARP), SHARP);
    evs.push(...r.events);
    s = r.state;
  }
  const rc = evs.find((e) => e.type === 'releaseCheck');
  assert.equal(rc.released, false);
  assert.equal(types(evs)[types(evs).indexOf('releaseCheck') + 1], 'yearStarted');
  // 接待：基準は 44 − 6 = 38。能力 40 なら残る（通常なら戦力外）
  assert.equal(D.releaseCheck({ stage: 'workHigh', year: 1, overall: 40, mode: 'easy' }).released, false);
  assert.equal(D.releaseCheck({ stage: 'workHigh', year: 1, overall: 40, mode: 'normal' }).released, true);
});

test('JSON で写した途中の draftChoice から続けても同じ結果。同じシードなら同じ', () => {
  const choice = E.step(withStats(stateInWork('workHigh', 3, 'draft'), 60), { type: 'draft' }, SHARP).state;
  for (const c of ['retire', 'continue']) {
    const a = E.step(choice, { type: 'decideDraft', choice: c }, SHARP);
    const b = E.step(JSON.parse(JSON.stringify(choice)), { type: 'decideDraft', choice: c }, SHARP);
    deq(a, b, c);
  }
  deq(SIM.playOne({ seed: 909, mode: 'easy' }), SIM.playOne({ seed: 909, mode: 'easy' }));
});

// ---------------------------------------------------------------------------
// 保存（11節）：roles・drafts、年齢、古いデータ
// ---------------------------------------------------------------------------

test('保存：経歴に roles と drafts。M8 までのデータは項目を足さずに読み、careerRoles・careerDrafts で解釈する。形の誤りは読まない', () => {
  // 通しのプレイで入団した選手：経歴の roles は年ごとの立場、drafts は受けたドラフト
  let checked = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const { state } = SIM.playOne({ seed });
    if (!state.result) continue;
    checked++;
    const saved = state.result;
    saved.career.forEach((e, i) => {
      const rec = state.career.stages[i];
      // 段階の途中で終わった年（高卒社会人の3・4年目の入団など）は null（M15 で乱数の並びが変わり、この seed の範囲に入った）
      deq(e.roles, rec.years.map((y) => y.role).concat(new Array(e.roles.length - rec.years.length).fill(null)));
      assert.equal(e.roles.length, C.timeline.stages[e.stage].spins);
      assert.equal(e.drafts.length, rec.drafts.length);
      if (e.draft) deq(e.drafts[e.drafts.length - 1].kind, e.draft.kind);
    });
    const text = Dopa.save.serialize(Dopa.save.addPlayer(Dopa.save.emptyStore(), saved).store);
    deq(Dopa.save.parse(text).store.players[0], saved, '書いて読んで同じ');
  }
  assert.ok(checked > 10);
  // M8 までの形（roles・drafts がない）：parse で項目を足さない（PO の決定 2026-12-06）。parse → serialize で元の文字列と同じ。
  // 読む側は careerRoles（なければ null）・careerDrafts（なければ [draft] か []）で解釈する
  const old = makeSaved(C);
  for (const e of old.career) {
    delete e.roles;
    delete e.drafts;
  }
  const oldText = JSON.stringify({ v: C.save.storeVersion, players: [old] });
  const parsed = Dopa.save.parse(oldText);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.dropped, 0);
  assert.equal(Dopa.save.serialize(parsed.store), oldText, '書き出すと元の文字列と同じ');
  const p = parsed.store.players[0];
  for (const e of p.career) assert.ok(!('roles' in e) && !('drafts' in e), '項目を足さない');
  const high = p.career.find((e) => e.stage === 'high');
  deq(core.save.careerDrafts(high), [high.draft]);
  deq(Dopa.save.careerDrafts(p.career.find((e) => e.stage === 'elementary')), []);
  for (const e of p.career) assert.equal(Dopa.save.careerRoles(e), null);
  // 新しい形（roles・drafts あり）はその写し。null の roles は null。写しなので元を変えない
  const entry = { roles: ['bench', 'regular', 'regular'], draft: { kind: 'high', year: 3 }, drafts: [{ kind: 'high', year: 3 }] };
  deq(core.save.careerRoles(entry), entry.roles);
  deq(core.save.careerDrafts(entry), entry.drafts);
  core.save.careerDrafts(entry)[0].kind = 'x';
  core.save.careerRoles(entry)[0] = 'x';
  assert.equal(entry.drafts[0].kind, 'high');
  assert.equal(entry.roles[0], 'bench');
  assert.equal(core.save.careerRoles({ roles: null }), null);
  // StageRecord（state の段階の記録）でも同じ
  const { state } = SIM.playOne({ seed: 22 });
  for (const r of state.career.stages) deq(core.save.careerDrafts(r), r.drafts);
  deq(core.save.careerDrafts(null), []);
  assert.equal(core.save.careerRoles(undefined), null);
  // 形の誤り：roles に知らない立場、drafts が配列でない、year が範囲外
  const bad1 = makeSaved(C);
  bad1.career[1].roles = ['regular', 'captain', 'out'];
  const bad2 = makeSaved(C);
  bad2.career[1].drafts = 'x';
  const bad3 = makeSaved(C);
  bad3.career[1].draft = Object.assign({}, bad3.career[1].draft, { year: 9 });
  for (const b of [bad1, bad2, bad3]) assert.equal(core.save.isValidPlayer(b), false, JSON.stringify(b.career[1]));
});

// ---------------------------------------------------------------------------
// 表示の補助（10節）
// ---------------------------------------------------------------------------

test('roleLabel・endingLabel：立場の名前と終わり方の文（PO の決定の文言）', () => {
  assert.equal(Dopa.view.roleLabel('regular'), 'レギュラー');
  assert.equal(Dopa.view.roleLabel('bench'), 'ベンチ入り');
  assert.equal(Dopa.view.roleLabel('out'), 'ベンチ外');
  assert.equal(Dopa.view.roleLabel('x'), 'x');
  assert.equal(Dopa.view.endingLabel({ reason: 'joined' }), '入団');
  assert.equal(Dopa.view.endingLabel({ reason: 'quit' }), '引退を選んだ');
  assert.equal(Dopa.view.endingLabel({ reason: 'lastDraft' }), '指名されず引退');
  assert.equal(Dopa.view.endingLabel({ reason: 'released' }), '退団して引退'); // M11（T-1103、V7・D-111）
  // reason がない古い形は type から
  assert.equal(Dopa.view.endingLabel({ type: 'joined' }), '入団');
  assert.equal(typeof Dopa.view.endingLabel({ type: 'retired' }), 'string');
  // 社会人5年目までの学年
  assert.ok(Dopa.view.gradeLabel('workHigh', 5));
});

// ---------------------------------------------------------------------------
// バランス検証の集計（14節）
// ---------------------------------------------------------------------------

test('SimReport.extra：routesByAge・endings・released・roles・hsNationalWins.regularOnly。同じ seed なら同じ', () => {
  const rep = SIM.run({ n: 400, seed: 5 });
  const x = rep.extra;
  for (const k of ['routesByAge', 'endings', 'released', 'roles']) assert.ok(x[k], k);
  assert.ok(x.hsNationalWins && x.hsNationalWins.regularOnly, 'regularOnly');
  // 終わり方の合計は人数
  const endTotal = Object.values(x.endings).reduce((a, v) => a + (typeof v === 'number' ? v : v.count || 0), 0);
  assert.equal(endTotal, 400, JSON.stringify(x.endings));
  // 立場の割合：段階ごとに割合の和が1、小学でもレギュラーでない年がある（小学は6年 × 人数）
  for (const st of Object.keys(x.roles)) {
    const r = x.roles[st];
    near(r.regular + r.bench + r.out, 1, st);
  }
  assert.equal(x.roles.elementary.years, 400 * 6);
  assert.ok(x.roles.elementary.bench + x.roles.elementary.out > 0);
  // 戦力外：高卒社会人は1〜4年目、大卒社会人は1年目
  assert.equal(x.released.workHigh.length, 4);
  assert.equal(x.released.workUniv.length, 1);
  // 高卒社会人の入団の年齢別
  deq(Object.keys(x.routesByAge.workHigh), ['21', '22', '23']);
  deq(SIM.run({ n: 400, seed: 5 }), rep);
});
