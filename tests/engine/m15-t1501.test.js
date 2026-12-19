'use strict';
// T-1501（M15）：Y2〜Y5 の仕組みと Y3 の候補（エンジン）
// 企画書：画面構成・UI ＞ 改善の反映（M15）Y2〜Y5、進学先とレギュラー、大会、難易度モード
// 決定：D-167（Y1・Y4 の形）、D-168（Y2 の形）、D-169（Y3 の形）、D-170（部費ガチャの値）、D-171（Y5 の形）、D-172（目標・調整）
// docs/api.md 19節「M15 の約束」（19.1 規則、19.2 イベント、19.6 バランス検証、19.7 config）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, json } = require('./helpers/stats.js');
const { withM14Values, rngDigest, stepDigest } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const REF = Dopa.createConfig(Dopa.configPatches.reference);
const M14C = withM14Values(C);
const core = Dopa.core;
const SC = core.school;
const T = core.tournament;
const R = core.rng;
const E = Dopa.engine;
const SIM = Dopa.sim;
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, (msg || '') + ' ' + a + ' / ' + b);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const logistic = (ov, base, scale) => 1 / (1 + Math.exp(-(ov - base) / scale));
const CHOOSE_STAGES = ['junior', 'high', 'university', 'workHigh', 'workUniv'];
const KIDS = C.schools.regularBaseByYear.elementary;
const KIDS_SCALE = C.schools.regularLogisticScaleByStage.elementary;
const KIDS_BENCH = C.schools.benchOffsetByStage.elementary;
const LUCK = C.modes.veryEasy.luck;

function makePlayer(kind, value) {
  const stats = {};
  for (const s of C.player.stats[kind]) stats[s] = value;
  return { id: 'ptest', name: 'テスト', kind, stats, abilities: [] };
}

// ---------------------------------------------------------------------------
// (Y2) 小学の学年ごとの基準と幅、ベンチ入りの基準（D-168 (2)(3)）
// ---------------------------------------------------------------------------

test('Y2：小学の基準は学年ごと（regularBaseByYear.elementary）、幅は小学だけ（regularLogisticScaleByStage.elementary）', () => {
  assert.equal(KIDS.length, C.timeline.stages.elementary.spins);
  assert.ok(KIDS_SCALE > 0 && KIDS_SCALE !== C.schools.regularLogisticScale);
  for (let y = 1; y <= KIDS.length; y++) {
    const o = { year: y };
    assert.equal(SC.regularBase('kids', 'elementary', C, o), KIDS[y - 1], '小' + y);
    for (const ov of [0, KIDS[y - 1] - 4, KIDS[y - 1], KIDS[y - 1] + 3, 100]) {
      near(SC.regularChance(ov, 'kids', 'elementary', C, o), logistic(ov, KIDS[y - 1], KIDS_SCALE), '小' + y + ' 総合' + ov);
    }
    near(SC.regularChance(KIDS[y - 1], 'kids', 'elementary', C, o), 0.5);
  }
  // 小学以外は学年によらず regularBase[stage] + 学校の加減、幅は regularLogisticScale（3）
  for (const stage of CHOOSE_STAGES) {
    for (const type of ['public', 'elite']) {
      const base = C.schools.regularBase[stage] + C.schools.types[type].regularOffset;
      for (const y of [1, 2, 3]) {
        assert.equal(SC.regularBase(type, stage, C, { year: y }), base, type + ' ' + stage + ' ' + y);
        near(SC.regularChance(base + 5, type, stage, C, { year: y }), logistic(5, 0, C.schools.regularLogisticScale));
      }
    }
  }
});

test('Y2：ベンチ入りの基準は 小学なら基準 + benchOffsetByStage.elementary、ほかは 基準 + benchOffset（−8）。ベンチ入りも同じ幅', () => {
  assert.equal(C.schools.benchOffset, -8);
  for (let y = 1; y <= KIDS.length; y++) {
    const o = { year: y };
    const bb = KIDS[y - 1] + KIDS_BENCH;
    assert.equal(SC.benchBase('kids', 'elementary', C, o), bb);
    near(SC.benchChance(bb, 'kids', 'elementary', C, o), 0.5);
    near(SC.benchChance(bb + 2, 'kids', 'elementary', C, o), logistic(2, 0, KIDS_SCALE));
    const rc = SC.roleChances(bb, 'kids', 'elementary', C, o);
    near(rc.regular + rc.bench + rc.out, 1);
    near(rc.bench, (1 - rc.regular) * 0.5);
  }
  for (const stage of CHOOSE_STAGES) assert.equal(SC.benchBase('public', stage, C, { year: 2 }), SC.regularBase('public', stage) - 8);
  // 参照モード（benchOffset が null）はベンチ入りを判定しない（段階ごとの加減があっても）
  const refWithStage = Dopa.createConfig(Dopa.configPatches.reference, { schools: { benchOffsetByStage: { elementary: -12 }, types: { kids: { regularOffset: 0 } } } });
  assert.equal(SC.benchBase('kids', 'elementary', refWithStage), null);
  assert.equal(SC.benchChance(10, 'kids', 'elementary', refWithStage), null);
});

test('Y2：opts を省くと今の値（小学以外は M14 と同じ、小学は1年目の基準）。year を省くと1年目、mode を省くと寄せない', () => {
  for (const stage of CHOOSE_STAGES) {
    for (const type of ['public', 'elite', 'rising', 'poor']) {
      for (const ov of [20, 45, 70]) {
        deq(SC.roleChances(ov, type, stage), SC.roleChances(ov, type, stage, M14C), type + ' ' + stage);
        deq(SC.roleChances(ov, type, stage), SC.roleChances(ov, type, stage, C, { year: 3, mode: 'normal' }));
        assert.equal(SC.regularBase(type, stage), SC.regularBase(type, stage, M14C));
        assert.equal(SC.benchBase(type, stage), SC.benchBase(type, stage, M14C));
        assert.equal(SC.regularChance(ov, type, stage), SC.regularChance(ov, type, stage, M14C));
        assert.equal(SC.benchChance(ov, type, stage), SC.benchChance(ov, type, stage, M14C));
      }
    }
  }
  for (const ov of [10, 23, 30]) {
    deq(SC.roleChances(ov, 'kids', 'elementary'), SC.roleChances(ov, 'kids', 'elementary', C, { year: 1 }));
    deq(SC.roleChances(ov, 'kids', 'elementary', C, {}), SC.roleChances(ov, 'kids', 'elementary', C, { year: 1, mode: 'normal' }));
  }
  // 公開の関数（Dopa.engine）も同じ5番目の引数を受ける
  deq(E.roleChances(30, 'kids', 'elementary', undefined, { year: 4, mode: 'veryEasy' }), SC.roleChances(30, 'kids', 'elementary', C, { year: 4, mode: 'veryEasy' }));
  near(E.regularChance(30, 'kids', 'elementary', undefined, { year: 6 }), logistic(30, KIDS[5], KIDS_SCALE));
  assert.throws(() => SC.regularBase('public', 'high', C, { mode: 'hard' }), /モード/);
});

// ---------------------------------------------------------------------------
// (Y5) 超接待の寄せ方（D-171）
// ---------------------------------------------------------------------------

test('Y5：超接待はレギュラーとベンチ入りの基準が regularBaseShift（−5）だけ下がる（小学を含む）。確定の学校・通常・接待は変わらない', () => {
  assert.equal(LUCK.regularBaseShift, -5);
  const V = { mode: 'veryEasy' };
  for (const stage of CHOOSE_STAGES) {
    for (const type of ['public', 'elite']) {
      assert.equal(SC.regularBase(type, stage, C, V), SC.regularBase(type, stage) + LUCK.regularBaseShift, type + ' ' + stage);
      assert.equal(SC.benchBase(type, stage, C, V), SC.benchBase(type, stage) + LUCK.regularBaseShift);
      for (const m of ['normal', 'easy']) {
        assert.equal(SC.regularBase(type, stage, C, { mode: m }), SC.regularBase(type, stage));
        assert.equal(SC.benchBase(type, stage, C, { mode: m }), SC.benchBase(type, stage));
      }
    }
    for (const type of ['rising', 'poor']) {
      assert.equal(SC.regularBase(type, stage, C, V), null);
      deq(SC.roleChances(0, type, stage, C, V), { regular: 1, bench: 0, out: 0 });
    }
  }
  for (let y = 1; y <= KIDS.length; y++) {
    assert.equal(SC.regularBase('kids', 'elementary', C, { year: y, mode: 'veryEasy' }), KIDS[y - 1] + LUCK.regularBaseShift);
  }
  // 通常・接待に luck のキーはない
  assert.equal(SC.luckOf('normal', C), null);
  assert.equal(SC.luckOf('easy', C), null);
  assert.equal(SC.luckOf(undefined, C), null);
  deq(SC.luckOf('veryEasy', C), LUCK);
});

test('Y5：超接待の大会の表は、いちばん下の段を (1 − tournamentLowCut) 倍にし、減らした分を上の段へ元の比で配る（合計1）', () => {
  assert.equal(LUCK.tournamentLowCut, 0.3);
  for (const type of ['public', 'elite', 'rising', 'poor', 'kids']) {
    const base = C.tournament.dist[type];
    const d = T.distFor({ schoolType: type, teammateBonus: 0, abilities: [], mode: 'veryEasy' });
    near(sum(d), 1, type + ' の合計');
    near(d[0], base[0] * (1 - LUCK.tournamentLowCut), type + ' のいちばん下');
    // 上の段の比は元の表と同じ
    for (let i = 2; i < base.length; i++) near(d[i] / d[1], base[i] / base[1], type + ' の上の段の比 ' + i);
    for (let i = 1; i < base.length; i++) assert.ok(d[i] > base[i], type + ' の段 ' + i + ' は上がる');
    // 通常・接待・mode なしは寄せない（M14 と同じ）
    for (const mode of ['normal', 'easy', undefined]) deq(T.distFor({ schoolType: type, teammateBonus: 0, abilities: [], mode }), T.distFor({ schoolType: type, teammateBonus: 0, abilities: [] }));
    // チームメイト・大舞台の申し子の倍率は、寄せた表にかける
    const cap = C.teammates.bonusCap;
    const mult = T.upperMult({ teammateBonus: cap, abilities: ['bigStage'] }).mult;
    deq(T.distFor({ schoolType: type, teammateBonus: cap, abilities: ['bigStage'], mode: 'veryEasy' }), T.scaleDist(T.lowCut(base, LUCK.tournamentLowCut), mult, C.teammates.tournament.normalize));
  }
  // lowCut の端
  deq(T.lowCut([0.5, 0.5, 0, 0, 0], 0), [0.5, 0.5, 0, 0, 0]);
  deq(T.lowCut([1, 0, 0, 0, 0], 0.3), [1, 0, 0, 0, 0]);
  assert.throws(() => T.lowCut([0.5, 0.5], 1.5));
});

test('Y5：core.tournament.play は input の mode で寄せた表から引く（超接待は下の段が減る）', () => {
  const n = 20000;
  const countLow = (mode) => {
    let rng = R.create(5);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const r = T.play({ player: makePlayer('batter', 40), mode, stage: 'high', year: 1, schoolType: 'public', teammateBonus: 0, bestTier: -1 }, rng);
      rng = r.rng;
      if (r.event.tier === 0) low++;
    }
    return low;
  };
  assertRate(countLow('veryEasy'), n, C.tournament.dist.public[0] * (1 - LUCK.tournamentLowCut), '超接待のいちばん下');
  assertRate(countLow('normal'), n, C.tournament.dist.public[0], '通常のいちばん下');
});

// ---------------------------------------------------------------------------
// (Y4) 部費ガチャの5段階（D-167・D-170）
// ---------------------------------------------------------------------------

test('Y4：部費ガチャは5段階（大当たり・当たり・ふつう・ハズレ・大ハズレ）。超接待は確率を置き換え、通常・接待は表の確率', () => {
  const table = C.schools.poorLuck;
  deq(table.map((l) => l.id), ['jackpot', 'good', 'normal', 'bust', 'bigBust']);
  deq(table.map((l) => l.label), ['大当たり年', '当たり年', 'ふつうの年', 'ハズレ年', '大ハズレ年']);
  deq(SC.poorLuckProbs('normal', C), table.map((l) => l.prob));
  deq(SC.poorLuckProbs('easy', C), table.map((l) => l.prob));
  deq(SC.poorLuckProbs(undefined, C), table.map((l) => l.prob));
  deq(SC.poorLuckProbs('veryEasy', C), LUCK.poorLuckProbs);
  const bad = Dopa.createConfig({ modes: { veryEasy: { luck: { poorLuckProbs: [0.5, 0.5] } } } });
  assert.throws(() => SC.poorLuckProbs('veryEasy', bad), /確率の数/);
  // 乱数は今と同じく1つ（weightedIndex）。poorLuck イベントに probs（その年の抽選に使った確率）
  for (const mode of ['normal', 'easy', 'veryEasy']) {
    const n = 40000;
    const counts = table.map(() => 0);
    let rng = R.create(11);
    for (let i = 0; i < n; i++) {
      const res = SC.rollPoorLuck({ zoneYears: 1, mode }, rng);
      const r = R.stream(rng);
      r.float();
      deq(res.rng, r.state(), '乱数は1つ');
      rng = res.rng;
      counts[table.findIndex((l) => l.id === res.luck)]++;
      deq(res.events[0].probs, SC.poorLuckProbs(mode, C));
      assert.equal(res.events[0].growthMult, table.find((l) => l.id === res.luck).growthMult);
    }
    SC.poorLuckProbs(mode, C).forEach((p, i) => assertRate(counts[i], n, p, mode + ' ' + table[i].id));
  }
  // yearStart は mode を部費ガチャに渡す
  let rng = R.create(12);
  for (let i = 0; i < 200; i++) {
    const res = SC.yearStart({ schoolType: 'poor', stage: 'high', year: 1 + (i % 3), overall: 30, regular: true, zoneYears: 0, mode: 'veryEasy', abilities: [] }, rng);
    rng = res.rng;
    deq(res.events.find((e) => e.type === 'poorLuck').probs, LUCK.poorLuckProbs);
  }
});

// T-1503（M15 の調整）：大当たり年 1.8 → 2.0、ハズレ年 0.5 → 0.45。T-1603 の再調整（M16）：大当たり年 1.6、ハズレ年 0.5。
// id で引けることは変わらない
test('Y4：前の版の id（jackpot・normal・bust）は5段階の表でそのまま引ける（bust は「ハズレ年」）', () => {
  assert.equal(SC.practiceMult({ schoolType: 'poor', luck: 'jackpot' }), 1.6);
  assert.equal(SC.practiceMult({ schoolType: 'poor', luck: 'normal' }), 1.0);
  assert.equal(SC.practiceMult({ schoolType: 'poor', luck: 'bust' }), 0.5);
  assert.equal(SC.practiceMult({ schoolType: 'poor', luck: 'good' }), C.schools.poorLuck[1].growthMult);
  assert.equal(SC.practiceMult({ schoolType: 'poor', luck: 'bigBust' }), C.schools.poorLuck[4].growthMult);
  // M14 の表の id はすべて新しい表にある
  for (const l of M14C.schools.poorLuck) assert.ok(C.schools.poorLuck.some((x) => x.id === l.id), l.id);
});

test('Y4・Y5：通しプレイの poorLuck イベントの probs は、そのプレイのモードの確率', () => {
  const seen = { normal: 0, veryEasy: 0 };
  for (const mode of ['normal', 'veryEasy']) {
    for (let seed = 1; seed <= 200 && seen[mode] < 10; seed++) {
      let state = E.newGame({ seed, now: 0 }).state;
      const opts = { seed, mode, policy: 'random' };
      while (state.phase !== 'result') {
        const r = E.step(state, SIM.autoAction(state, opts));
        for (const e of r.events) {
          if (e.type !== 'poorLuck') continue;
          deq(e.probs, SC.poorLuckProbs(mode, C));
          seen[mode]++;
        }
        state = r.state;
      }
    }
  }
  assert.ok(seen.normal >= 10 && seen.veryEasy >= 10, JSON.stringify(seen));
});

// ---------------------------------------------------------------------------
// (Y2) 小学の大会（D-168 (1)）
// ---------------------------------------------------------------------------

test('Y2：小学の大会は小1〜小6。小1〜小5はレギュラーだけ（ベンチ入り・ベンチ外は held: false、イベントなし）、小6はベンチ入りも', () => {
  deq(C.timeline.stages.elementary.tournamentYears, [1, 2, 3, 4, 5, 6]);
  assert.equal(C.schools.types.kids.tournamentFromYear, 1);
  assert.equal(C.schools.types.kids.benchTournamentFromYear, 6);
  assert.equal(SC.benchTournamentFromYear('kids'), 6);
  for (const type of ['public', 'elite', 'rising', 'poor']) assert.equal(SC.benchTournamentFromYear(type), null, type);
  for (let y = 1; y <= 5; y++) {
    deq(SC.tournamentEntry({ schoolType: 'kids', stage: 'elementary', year: y, role: 'regular' }), { held: true, ok: true, reason: null });
    for (const role of ['bench', 'out']) {
      deq(SC.tournamentEntry({ schoolType: 'kids', stage: 'elementary', year: y, role }), { held: false, ok: false, reason: null });
      deq(T.entry({ schoolType: 'kids', stage: 'elementary', year: y, role }), { held: false, ok: false, event: null });
    }
    // playsGames は今までどおり（ベンチ外だけ false）
    assert.equal(SC.playsGames({ schoolType: 'kids', stage: 'elementary', year: y, role: 'bench' }), true);
    assert.equal(SC.playsGames({ schoolType: 'kids', stage: 'elementary', year: y, role: 'out' }), false);
  }
  deq(SC.tournamentEntry({ schoolType: 'kids', stage: 'elementary', year: 6, role: 'bench' }), { held: true, ok: true, reason: null });
  deq(T.entry({ schoolType: 'kids', stage: 'elementary', year: 6, role: 'out' }).event, { type: 'tournamentSkipped', reason: 'notRegular' });
  // ほかの学校は変わらない（ベンチ入りは1年目から、ベンチ外は notRegular）
  deq(SC.tournamentEntry({ schoolType: 'elite', stage: 'high', year: 1, role: 'bench' }), { held: true, ok: true, reason: null });
  deq(SC.tournamentEntry({ schoolType: 'public', stage: 'junior', year: 1, role: 'out' }), { held: true, ok: false, reason: 'notRegular' });
});

test('Y2：通しプレイで、小1〜小5はレギュラーの年だけ大会（ドパっ子杯）。ベンチ入り・ベンチ外の年は大会も tournamentSkipped もない。小6はベンチ入りも出る', () => {
  const seen = { regularTour: 0, notRegular: 0, bench6: 0, out6: 0, tours: 0 };
  for (const mode of ['normal', 'veryEasy']) {
    for (let seed = 1; seed <= 150; seed++) {
      let state = E.newGame({ seed, now: 0 }).state;
      const opts = { seed, mode, policy: 'smart' };
      while (state.phase !== 'result' && !(state.career && state.career.stage !== 'elementary')) {
        const r = E.step(state, SIM.autoAction(state, opts));
        const c = state.career;
        if (state.phase === 'spin' && c && c.stage === 'elementary') {
          const label = mode + ' seed ' + seed + ' 小' + c.year + ' ' + c.role;
          const skipped = r.events.some((e) => e.type === 'tournamentSkipped');
          if (c.year < 6) {
            if (c.role === 'regular') {
              assert.equal(r.state.phase, 'tournament', label);
              seen.regularTour++;
            } else {
              assert.notEqual(r.state.phase, 'tournament', label);
              assert.ok(!skipped, label);
              seen.notRegular++;
            }
          } else if (c.role === 'out') {
            assert.ok(skipped, label);
            seen.out6++;
          } else {
            assert.equal(r.state.phase, 'tournament', label);
            if (c.role === 'bench') seen.bench6++;
          }
        }
        for (const e of r.events) {
          if (e.type !== 'tournament') continue;
          assert.equal(e.stage, 'elementary');
          assert.equal(e.title, C.tournament.names.elementary.title);
          if (e.year < 6) assert.equal(e.role, 'regular');
          seen.tours++;
        }
        state = r.state;
      }
    }
  }
  assert.ok(seen.regularTour > 100 && seen.notRegular > 100 && seen.bench6 > 5, JSON.stringify(seen));
});

test('Y2・Y5：通しプレイの regularCheck の確率は、その学年・そのモードの値（chance・benchChance・roleChances）', () => {
  let checked = 0;
  for (const mode of ['normal', 'veryEasy']) {
    for (let seed = 1; seed <= 40; seed++) {
      let state = E.newGame({ seed, now: 0 }).state;
      const opts = { seed, mode, policy: 'random' };
      while (state.phase !== 'result') {
        const r = E.step(state, SIM.autoAction(state, opts));
        const e = r.events.find((x) => x.type === 'regularCheck' && !x.guaranteed);
        if (e) {
          const c = r.state.career;
          const ov = core.draft.overall(r.state.player.stats);
          const o = { year: c.year, mode };
          near(e.chance, SC.regularChance(ov, c.school.type, c.stage, C, o));
          deq(e.roleChances, SC.roleChances(ov, c.school.type, c.stage, C, o));
          if (e.benchChance !== null) near(e.benchChance, SC.benchChance(ov, c.school.type, c.stage, C, o));
          checked++;
        }
        state = r.state;
      }
    }
  }
  assert.ok(checked > 200, String(checked));
});

// ---------------------------------------------------------------------------
// (Y3) 進学先の候補（D-169）
// ---------------------------------------------------------------------------

test('Y3：候補はいつも4つ、普通・急成長新設・無名・強豪の順。種類の乱数を引かず、名前は index の順に prefix → suffix（prefix は重ならない）', () => {
  deq(C.schools.offerOrder, ['public', 'rising', 'poor', 'elite']);
  let rng = R.create(3);
  for (let i = 0; i < 2000; i++) {
    const stage = CHOOSE_STAGES[i % CHOOSE_STAGES.length];
    const res = SC.rollOffers({ stage, overall: 40 }, rng);
    deq(res.offers.map((o) => o.school.type), C.schools.offerOrder);
    deq(res.offers.map((o) => o.index), [0, 1, 2, 3]);
    const heads = res.offers.map((o) => C.schools.namePool.prefixes.find((p) => o.school.name.startsWith(p)));
    assert.equal(new Set(heads).size, 4, heads.join(','));
    // 乱数は名前の分だけ（4校 × prefix・suffix の pick）
    const r = R.stream(rng);
    for (let k = 0; k < 8; k++) r.float();
    deq(res.rng, r.state(), '乱数は8つ');
    rng = res.rng;
  }
});

test('Y3：進学先カードの立場の確率は1年目・そのプレイのモードの値（rollOffers の input の mode）', () => {
  for (const stage of CHOOSE_STAGES) {
    for (const mode of ['normal', 'easy', 'veryEasy', undefined]) {
      const res = SC.rollOffers({ stage, overall: 45, mode }, R.create(9));
      for (const o of res.offers) {
        const opt = { year: 1, mode };
        deq(o.roleChances, SC.roleChances(45, o.school.type, stage, C, opt));
        assert.equal(o.regularChance, SC.regularChance(45, o.school.type, stage, C, opt));
        assert.equal(o.regularBase, SC.regularBase(o.school.type, stage, C, opt));
        assert.equal(o.benchBase, SC.benchBase(o.school.type, stage, C, opt));
      }
    }
  }
  // 通しプレイの pending の候補は、そのプレイのモードの値
  const s = (function () {
    let st = E.newGame({ seed: 5, now: 0 }).state;
    while (st.phase !== 'school') st = E.step(st, SIM.autoAction(st, { mode: 'veryEasy' })).state;
    return st;
  })();
  const ov = core.draft.overall(s.player.stats);
  for (const o of s.pending.offers) deq(o.roleChances, SC.roleChances(ov, o.school.type, s.pending.stage, C, { year: 1, mode: 'veryEasy' }));
});

// ---------------------------------------------------------------------------
// 参照モード・M14 の値の config（D-169 (4)・D-170・D-171 (6)・D-172 (2)）
// ---------------------------------------------------------------------------

test('参照モード：候補は3つ（普通＋ランダム2）、小学の大会は小6だけ、部費ガチャは3段階、超接待の寄せ方なし', () => {
  let rng = R.create(1);
  for (let i = 0; i < 300; i++) {
    const res = SC.rollOffers({ stage: 'high', overall: 40, mode: 'veryEasy' }, rng, REF);
    rng = res.rng;
    assert.equal(res.offers.length, 3);
    assert.equal(res.offers[0].school.type, 'public');
  }
  for (let y = 1; y <= 5; y++) deq(SC.tournamentEntry({ schoolType: 'kids', stage: 'elementary', year: y, role: 'regular' }, REF), { held: false, ok: false, reason: null });
  deq(SC.tournamentEntry({ schoolType: 'kids', stage: 'elementary', year: 6, role: 'regular' }, REF), { held: true, ok: true, reason: null });
  deq(REF.schools.poorLuck.map((l) => l.id), ['jackpot', 'normal', 'bust']);
  deq(SC.poorLuckProbs('veryEasy', REF), REF.schools.poorLuck.map((l) => l.prob));
  assert.equal(SC.luckOf('veryEasy', REF), null);
  deq(T.distFor({ schoolType: 'public', teammateBonus: 0, abilities: [], mode: 'veryEasy' }, REF), T.distFor({ schoolType: 'public', teammateBonus: 0, abilities: [] }, REF));
  // 小学は確定（参照モード。M9 から）、ほかの基準は寄せない
  deq(SC.roleChances(0, 'kids', 'elementary', REF, { year: 3, mode: 'veryEasy' }), { regular: 1, bench: 0, out: 0 });
  assert.equal(SC.regularBase('public', 'high', REF, { mode: 'veryEasy' }), SC.regularBase('public', 'high', REF));
});

test('M14 の値に戻した config（withM14Values）では、M15 の前と同じ乱数の並び（要約のテストの前提。D-172 (2)）', () => {
  // M15 の config と M14 の値の config は、同じ seed でも違う通しプレイになる（候補の乱数がなくなる）
  const a = rngDigest(Dopa, C);
  const b = rngDigest(Dopa, M14C);
  assert.notEqual(a.hash, b.hash);
  // M14 の値の config では、候補3つ・小学の大会は小6だけ・3段階・寄せない
  assert.equal(M14C.schools.offerCount, 3);
  assert.equal(M14C.schools.offerOrder, undefined);
  deq(M14C.timeline.stages.elementary.tournamentYears, [6]);
  deq(M14C.schools.poorLuck.map((l) => l.id), ['jackpot', 'normal', 'bust']);
  assert.equal(M14C.modes.veryEasy.luck, undefined);
  // 同じ config なら同じ要約（乱数はシード付き）
  deq(stepDigest(Dopa, C, 20), stepDigest(Dopa, C, 20));
});

// ---------------------------------------------------------------------------
// sim（D-172 (1)。docs/api.md 19.6）
// ---------------------------------------------------------------------------

test('sim：PlayerRecord の kidsRoles・kidsYears・kidsTours・tierCode・luckCode は state の記録と同じ', () => {
  const SIMC = core.sim;
  for (const k of ['kidsRoles', 'kidsYears', 'kidsTours', 'tierCode', 'luckCode']) assert.ok(SIMC.COLUMNS.includes(k), k);
  for (let seed = 1; seed <= 60; seed++) {
    const mode = ['normal', 'easy', 'veryEasy'][seed % 3];
    const t = SIMC.playTracked({ seed, mode, policy: seed % 2 ? 'random' : 'smart' }, C);
    const rec = SIMC.recordOf(t.state, t.hIn, C);
    const kids = t.state.career.stages[0];
    assert.equal(kids.stage, 'elementary');
    assert.equal(rec.kidsYears, kids.years.length);
    let code = rec.kidsRoles;
    for (const y of kids.years) {
      assert.equal(['regular', 'bench', 'out'][code % 3], y.role, 'seed ' + seed + ' 小' + y.year);
      code = Math.floor(code / 3);
    }
    assert.equal(rec.kidsTours, kids.years.filter((y) => y.tier !== null).length);
    const tiers = C.tournament.tiers.map(() => 0);
    const lucks = C.schools.poorLuck.map(() => 0);
    for (const r of t.state.career.stages) {
      for (const y of r.years) {
        if (y.tier !== null) tiers[y.tier]++;
        if (y.luck) lucks[C.schools.poorLuck.findIndex((l) => l.id === y.luck)]++;
      }
    }
    let tc = rec.tierCode;
    for (const c of tiers) {
      assert.equal(tc % 32, c);
      tc = Math.floor(tc / 32);
    }
    let lc = rec.luckCode;
    for (const c of lucks) {
      assert.equal(lc % 16, c);
      lc = Math.floor(lc / 16);
    }
  }
});

test('sim：SimReport.extra.m15 の形（小学の学年ごとの立場、小学の大会の回数、大会の段、部費ガチャ）', () => {
  const rep = SIM.run({ n: 200, seed: 3, mode: 'normal' });
  const m = rep.extra.m15;
  deq(Object.keys(m), ['kidsRoles', 'kidsTournaments', 'tiers', 'tiersTotal', 'poorLuck']);
  for (const k of ['genius', 'nonGenius', 'all']) {
    assert.equal(m.kidsRoles[k].length, 6);
    for (const row of m.kidsRoles[k]) if (row.n > 0) near(row.regular + row.bench + row.out, 1, k);
  }
  assert.equal(m.kidsRoles.all[0].n, 200);
  assert.equal(m.kidsRoles.genius[0].n + m.kidsRoles.nonGenius[0].n, 200);
  assert.equal(sum(m.kidsTournaments), 200);
  assert.equal(m.tiers.length, C.tournament.tiers.length);
  assert.equal(sum(m.tiers), m.tiersTotal);
  deq(m.poorLuck.ids, C.schools.poorLuck.map((l) => l.id));
  assert.equal(sum(m.poorLuck.years), m.poorLuck.total);
  // 小学の大会：小1〜小5はレギュラーの年だけ、小6はレギュラーかベンチ入りなら1回（ベンチ外でなければ）
  const regYears = m.kidsRoles.all.slice(0, 5).reduce((a, r) => a + r.regular * r.n, 0);
  const y6 = m.kidsRoles.all[5];
  const tours = m.kidsTournaments.reduce((a, c, k) => a + c * k, 0);
  near(tours, Math.round(regYears + (y6.regular + y6.bench) * y6.n));
});

test('sim：M15 の目標は8件（Y2a・Y2b・Y2c・Y2d・Y4a・Y4b・Y5・N1）。しきい値は config.sim.m15Goals（D-172 (1)）', () => {
  const G = C.sim.m15Goals;
  deq(G.kidsYear1, { genius: { min: 0.8 }, nonGenius: { max: 0.05 } });
  deq(G.kidsYear6, { min: 0.85, max: 0.95 });
  deq(G.kidsOut, { max: 0.1 });
  deq(G.poorLuckMean, { min: 0.88, max: 0.96 });
  deq(G.veryEasyGap, { bonus: 0.09, min: 6, max: 8 });
  deq(G.draftRate, { min: 0.35, max: 0.39 });
  const rows = SIM.overview({ n: 60, seed: 2 }).rows;
  const g = core.sim.m15Goals(rows, C);
  deq(g.items.map((x) => x.id), ['Y2a', 'Y2b', 'Y2c', 'Y2d', 'Y4a', 'Y4b', 'Y5', 'N1']);
  for (const x of g.items) assert.equal(typeof x.result.pass, 'boolean', x.id);
  assert.equal(g.pass, g.items.every((x) => x.result.pass));
  // stage2 の戻り値に m15Goals
  const sch = SIM.schools({ n: 20, seed: 2 }).rows;
  const s2 = SIM.stage2({ overview: rows, schools: sch });
  deq(s2.m15Goals.items.map((x) => x.id), g.items.map((x) => x.id));
  // Y4a・Y4b は config から計算する（仮の値で通常 0.94、超接待 1.14）
  near(core.sim.poorLuckMean(C.schools.poorLuck.map((l) => l.prob), C), sum(C.schools.poorLuck.map((l) => l.prob * l.growthMult)));
  const shape = core.sim.poorLuckShape(C);
  assert.equal(shape.pass, true, JSON.stringify(shape.checks));
  assert.ok(shape.veryEasy.mean > shape.normal.mean);
  // 参照モードの3段階は形を満たさない（大ハズレ年がない）
  assert.equal(core.sim.poorLuckShape(REF).checks.bigBust, false);
  // Y5 は M14 の X4b と同じ値
  const x4b = s2.goals.items.find((x) => x.id === 'X4b').result.value.gap;
  near(g.items.find((x) => x.id === 'Y5').result.value.gap, x4b);
});
