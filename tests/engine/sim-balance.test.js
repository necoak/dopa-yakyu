'use strict';
// T-109：バランス検証の集計（src/engine/sim.js）と参照モード（config.js の configPatches.reference）
// docs/dev-plan.md 5節（段階1の3基準、段階2の I1〜I10）、docs/api.md 14節（Dopa.sim）
// 企画書：バランス設計 ＞ 試算の前提 / 決定：D-009、D-015、D-016、D-021、D-028
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');
const { withM14Values } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const M14C = withM14Values(C);
const R = Dopa.createConfig(Dopa.configPatches.reference);
const SIM = Dopa.sim;
const core = Dopa.core;
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);
const I = C.sim.invariants;

// ---------------------------------------------------------------------------
// 再現性と、分けて計算しても同じ結果
// ---------------------------------------------------------------------------

test('run：同じ opts なら同じ SimReport、seed を変えると変わる', () => {
  const a = SIM.run({ n: 40, seed: 5, mode: 'easy', teammateBonus: 0.09 });
  const b = SIM.run({ n: 40, seed: 5, mode: 'easy', teammateBonus: 0.09 });
  deq(a, b);
  const c = SIM.run({ n: 40, seed: 6, mode: 'easy', teammateBonus: 0.09 });
  assert.notDeepEqual(json(a.finalOverall), json(c.finalOverall));
  // 参照モードでも同じ
  deq(SIM.run({ n: 30, seed: 2 }, R), SIM.run({ n: 30, seed: 2 }, R));
});

test('runJob・overviewJob：少しずつ進めても run・overview と同じ。done と total で進み具合が分かる', () => {
  const job = SIM.runJob({ n: 23, seed: 9, mode: 'normal' });
  assert.equal(job.total, 23);
  assert.equal(job.finished, false);
  assert.throws(() => job.reports(), /まだ/);
  let steps = 0;
  while (!job.step(5)) steps++;
  assert.equal(steps, 4);
  assert.equal(job.done, 23);
  deq(job.result(), SIM.run({ n: 23, seed: 9, mode: 'normal' }));

  const ov = SIM.overviewJob({ n: 4, seed: 3 });
  assert.equal(ov.total, 36);
  while (!ov.step(7));
  deq(ov.result(), SIM.overview({ n: 4, seed: 3 }));
});

test('simulate を範囲で分けて mergeAcc でつなぐと、まとめて回したのと同じ（tools/sim.mjs の並列）', () => {
  const spec = core.sim.specOf({ n: 12, seed: 40, mode: 'veryEasy', teammateBonus: 0.15 }, C);
  const whole = core.sim.simulate(spec, 0, 12, C);
  const parts = core.sim.mergeAcc(core.sim.mergeAcc(core.sim.simulate(spec, 0, 5, C), core.sim.simulate(spec, 5, 9, C)), core.sim.simulate(spec, 9, 12, C));
  deq(parts, whole);
  // JSON にして戻しても（worker の受け渡し）同じ集計
  deq(core.sim.finish(spec, json(parts), C), core.sim.finish(spec, whole, C));
});

test('recordOf：1人の記録は state の中身と合う', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const t = core.sim.playTracked({ seed, mode: 'normal', teammateBonus: 0.15 }, C);
    const s = t.state;
    const rec = core.sim.recordOf(s, t.hIn, C);
    const high = s.career.stages.find((r) => r.stage === 'high');
    // M6：ルートは state.ending から。引退は undrafted で、保存しないので評価は null
    assert.equal(core.sim.ROUTE_KEYS[rec.route], s.ending.type === 'joined' ? s.ending.route : 'undrafted');
    assert.equal(rec.overall, core.draft.overall(s.player.stats));
    if (s.result) assert.equal(rec.evalScore, rec.overall + core.teammates.potentialAdjustOf(s.result, C));
    else assert.equal(rec.evalScore, null);
    assert.equal(rec.genius, s.player.genius ? 1 : 0);
    assert.equal(rec.eliteYear1, high.school.type === 'elite' && high.regularYear === 1 ? 1 : 0);
    assert.equal(rec.hsWins, high.years.filter((y) => y.tier === 4).length);
    assert.ok(rec.hsStreak <= rec.hsWins);
    assert.equal(rec.h3, high.draft.scout.average);
    assert.ok(typeof rec.hIn === 'number' && rec.hIn <= rec.h3 + 1e-9, '高校入学時の総合は高3より大きくならない');
  }
});

// ---------------------------------------------------------------------------
// finish：集計の中身（手で作った記録で確かめる）
// ---------------------------------------------------------------------------

function accOf(records) {
  const acc = core.sim.emptyAcc();
  for (const r of records) {
    for (const k of core.sim.COLUMNS) acc[k].push(r[k]);
  }
  return acc;
}

function rec(over) {
  return Object.assign({ route: 4, overall: 50, evalScore: null, genius: 0, eliteYear1: 0, hsWins: 0, hsStreak: 0, hIn: 40, h3: 45 }, over);
}

test('finish：ルート別、境目の前後、高校入学時の帯、全国優勝の回数と連覇、上位の内訳', () => {
  const base = C.schools.regularBase.high;
  const T = C.draft.universityThreshold;
  const w = C.sim.boundaryWidth;
  const records = [
    rec({ route: 0, overall: 90, evalScore: 98, genius: 1, eliteYear1: 1, hsWins: 3, hsStreak: 3, hIn: base + 20, h3: 70 }),
    rec({ route: 1, overall: 70, evalScore: 73, hIn: base + 13, h3: T }), // 境目のすぐ上、指名
    rec({ route: 4, overall: 60, evalScore: null, hIn: base + 12.4, h3: T + w - 0.01 }), // すぐ上、指名なし（引退。評価なし）
    rec({ route: 2, overall: 58, evalScore: 61, hIn: base - 3, h3: T - 0.01 }), // すぐ下、指名
    rec({ route: 4, overall: 40, evalScore: null, hsWins: 2, hsStreak: 1, hIn: base - 12.5, h3: T - w }), // すぐ下の端
    rec({ route: 0, overall: 55, evalScore: 63, hIn: base - 13, h3: T + 0.5 }), // 高卒で指名 → 境目には数えない、帯の外
  ];
  const spec = core.sim.specOf({ n: records.length, seed: 1 }, C);
  const r = core.sim.finish(spec, accOf(records), C);
  assert.equal(r.n, 6);
  assert.equal(r.routes.high.count, 2);
  assert.equal(r.routes.high.meanOverall, (90 + 55) / 2);
  assert.equal(r.routes.high.meanEval, (98 + 63) / 2);
  assert.equal(r.routes.undrafted.count, 2);
  assert.equal(r.routes.undrafted.meanOverall, (60 + 40) / 2);
  assert.equal(r.routes.undrafted.meanEval, null, 'M6：引退した人は保存しないので評価はない');
  assert.ok(Math.abs(r.draftRate - 4 / 6) < 1e-12);
  assert.equal(r.finalOverall.max, 90);

  const b = r.extra.boundary;
  deq([b.below.n, b.below.drafted, b.above.n, b.above.drafted], [2, 1, 2, 1]);
  assert.equal(b.below.rate, 0.5);

  const bands = r.extra.entryBands;
  const find = (d) => bands.find((x) => d >= x.lo && d < x.hi);
  assert.equal(find(20).n, 1);
  assert.equal(find(13).n, 1); // +12.5 以上は「+13〜+17」
  assert.equal(find(12.4).n, 1); // 12.4 は「+8〜+12」
  assert.equal(find(-3).n, 1);
  assert.equal(find(-12.5).n, 1); // 下の端は含む
  assert.equal(bands.reduce((a, x) => a + x.n, 0), 5, '−13 はどの帯にも入らない');

  deq(r.extra.hsNationalWins.byWins, [4, 0, 1, 1]);
  deq(r.extra.hsNationalWins.byStreak, [4, 1, 0, 1]);

  const top = r.extra.top.find((t) => t.share === 0.01);
  assert.equal(top.count, 0, '6人の1%は0人');
  assert.equal(top.both, null);
  const p = r.extra.population;
  assert.ok(Math.abs(p.both - 1 / 6) < 1e-12);
});

test('finish：上位の内訳は最終総合の高い順（同じ値は先の人が上）', () => {
  const records = [];
  for (let i = 0; i < 1000; i++) records.push(rec({ overall: i === 500 ? 99 : i === 10 ? 99 : 50, genius: i === 10 ? 1 : 0, eliteYear1: i === 10 ? 1 : 0, hsWins: i === 500 ? 1 : 0, hsStreak: i === 500 ? 1 : 0 }));
  const r = core.sim.finish(core.sim.specOf({ n: 1000 }, C), accOf(records), C);
  const t = r.extra.top.find((x) => x.share === 0.001);
  assert.equal(t.count, 1);
  assert.equal(t.threshold, 99);
  assert.equal(t.both, 1, '同じ 99 なら番号の小さい10番の人が上');
  assert.equal(t.hsNationalWin, 0);
});

// ---------------------------------------------------------------------------
// 高校の進学先を固定する（forcedSchoolsStrict）
// ---------------------------------------------------------------------------

test('forcedSchoolsStrict：候補になくても高校をその種類にする。strict でなければ候補にあるときだけ', () => {
  let notOffered = 0;
  for (let seed = 1; seed <= 25; seed++) {
    for (const type of ['public', 'elite', 'rising', 'poor']) {
      const s = SIM.playOne({ seed, forcedSchools: { high: type }, forcedSchoolsStrict: true }).state;
      const high = s.career.stages.find((r) => r.stage === 'high');
      assert.equal(high.school.type, type);
      assert.equal(high.school.label, Dopa.core.school.schoolLabel(type, 'high'));
      // 高校の前（小学・中学）は固定しない場合と同じ
      const plain = SIM.playOne({ seed }).state;
      deq(s.career.stages.slice(0, 2), plain.career.stages.slice(0, 2));
    }
    // M15（Y3）：候補はいつも4種類すべてなので、strict でなくても強豪を選べる
    const loose = SIM.playOne({ seed, forcedSchools: { high: 'elite' } }).state;
    assert.equal(loose.career.stages.find((r) => r.stage === 'high').school.type, 'elite');
    // M14 の値（候補は普通+ランダム2）では、strict でなければ候補にないとき強豪にならない
    const old = Dopa.core.sim.playOne({ seed, forcedSchools: { high: 'elite' } }, M14C).state;
    if (old.career.stages.find((r) => r.stage === 'high').school.type !== 'elite') notOffered++;
  }
  assert.ok(notOffered > 0, 'strict でなければ、候補にないとき強豪にならない（M14 の値）');
});

test('schools：4種類を固定した SimReport。高校入学時の総合は4種類で同じ（同じ seed で高校の前までは同じ）', () => {
  const s = SIM.schools({ n: 20, seed: 3 });
  assert.equal(s.stage, 'high');
  deq(Object.keys(s.rows), ['public', 'elite', 'rising', 'poor']);
  const counts = (t) => s.rows[t].extra.entryBands.map((b) => b.n);
  for (const t of ['elite', 'rising', 'poor']) deq(counts(t), counts('public'));
  for (const t of Object.keys(s.rows)) {
    assert.equal(s.rows[t].extra.forcedSchoolsStrict, true);
    deq(s.rows[t].extra.forcedSchools, { high: t });
  }
});

// ---------------------------------------------------------------------------
// 参照モード（configPatches.reference）
// ---------------------------------------------------------------------------

test('参照モード：特殊能力を一切持たない（最初から・本塁打・ひらめき・継承）', () => {
  const mate = makeSaved(C, { abilities: ['talent:power', 'practiceDemon', 'bigStage', 'talent:speed'], position: 'first', route: 'high', drafted: true });
  // M8（D-067）：同じ選手は1枠だけなので、id の違う2人にする
  const mate2 = Object.assign({}, mate, { id: 'psaved002' });
  let plays = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const mode = ['normal', 'easy', 'veryEasy'][seed % 3];
    let { state } = Dopa.engine.newGame({ seed }, R);
    for (let i = 0; state.phase !== 'result'; i++) {
      const r = Dopa.engine.step(state, SIM.autoAction(state, { mode, teammates: [mate, mate2] }, R), R);
      for (const e of r.events) {
        assert.notEqual(e.type, 'abilityGained', 'seed ' + seed);
        assert.notEqual(e.type, 'abilityLost');
        assert.notEqual(e.type, 'abilityMissed');
      }
      state = r.state;
    }
    deq(state.player.abilities, []);
    plays++;
  }
  assert.equal(plays, 60);
  // 確率の値（D-028：節目の抽選も切る）
  assert.equal(R.startingAbilities.talentProb, 0);
  assert.equal(R.startingAbilities.minusProb, 0);
  for (const m of Object.keys(R.modes)) assert.equal(R.genius[m].startingRareCount, 0);
  for (const k of ['homeRunTalentProb', 'inspirationTalentProb', 'inspirationRareProb', 'overcomeProb']) assert.equal(R.acquisition[k], 0, k);
  for (const k of ['baseProb', 'samePositionAdd', 'highSchoolDraftedAdd']) assert.equal(R.teammates.inherit[k], 0, k);
  // 既定の config は変わらない
  assert.equal(C.acquisition.homeRunTalentProb, 0.2);
  assert.equal(C.genius.normal.startingRareCount, 1);
});

test('参照モード：ポジションの初期ボーナスなし、初期能力は 5〜25 の小数、自動プレイは野手（能力6つ）', () => {
  let fractional = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = SIM.playOne({ seed, mode: 'normal' }, R).state;
    const p = s.player;
    assert.equal(p.position, R.sim.autoPosition);
    assert.equal(p.kind, 'batter');
    assert.equal(Object.keys(p.initialStats).length, 6);
    const bonus = p.genius ? R.genius.normal.initialBonus : 0;
    for (const v of Object.values(p.initialStats)) {
      assert.ok(v >= R.player.initialStatMin + bonus && v < R.player.initialStatMax + bonus, String(v));
      if (!Number.isInteger(v)) fractional++;
    }
  }
  assert.ok(fractional > 200, '小数で引く');
  assert.equal(R.player.positionBonus, 0);
  // 既定は整数とボーナス +5、守備位置は seed % 7 番目
  const d = SIM.playOne({ seed: 3 }).state.player;
  for (const v of Object.values(d.initialStats)) assert.ok(Number.isInteger(v));
  assert.equal(d.position, Object.keys(C.player.positions)[3 % 7]);
  assert.equal(C.player.positionBonus, 5);
});

test('参照モード：新設の公式戦を段階の年数で切り詰めない（D-021 は既定だけ）', () => {
  assert.equal(core.school.tournamentFromYear('rising', 'workUniv', C), 2);
  assert.equal(core.school.tournamentFromYear('rising', 'workUniv', R), 3);
  assert.equal(core.school.tournamentFromYear('rising', 'high', R), 3);
  deq(core.school.tournamentEntry({ schoolType: 'rising', stage: 'workUniv', year: 2, regular: true }, C), { held: true, ok: true, reason: null });
  deq(core.school.tournamentEntry({ schoolType: 'rising', stage: 'workUniv', year: 2, regular: true }, R), { held: true, ok: false, reason: 'notYet' });
  // 参照モードでは、大卒社会人の新設で一度も出ずに終わり、スカウトは −3 だけ（D-016）
  const st = { bestTier: -1, schoolType: 'rising' };
  assert.equal(core.tournament.stageScout(st, R) + core.tournament.schoolScout(st, R), -3);
  assert.equal(core.tournament.stageScout(st, C) + core.tournament.schoolScout(st, C), -3 + C.schools.types.rising.scout);
});

test('参照モード：D-009・D-015・D-016 の値と、全機能より指名率が下がること', () => {
  // M9：参照モードはベンチ入りがなく（benchOffset null）、レギュラーでない年はベンチ外の倍率（強豪0.5）を使う
  assert.equal(R.schools.types.elite.growthOut, 0.5);
  assert.equal(R.schools.benchOffset, null);
  assert.equal(R.teammates.tournament.normalize, 'renormalize');
  assert.equal(R.scout.noTournamentAddsSchoolScout, false);
  assert.equal(R.schools.clampTournamentFromYear, false);
  // D-045：参照モードは T-501 で調整した値（指名ラインなど）を調整前に戻すので、全機能の側も同じ値にそろえて
  // 「特殊能力などを切った分」だけを比べる
  const pre = Dopa.createConfig({
    draft: { lines: R.draft.lines },
    modes: { easy: { draftLineShift: R.modes.easy.draftLineShift }, veryEasy: { draftLineShift: R.modes.veryEasy.draftLineShift } },
    schools: { types: { rising: { growthRegular: R.schools.types.rising.growthRegular, growthBench: R.schools.types.rising.growthBench } }, poorLuck: R.schools.poorLuck },
    tournament: { dist: { rising: R.tournament.dist.rising } },
  });
  const full = SIM.run({ n: 300, seed: 11 }, pre);
  const ref = SIM.run({ n: 300, seed: 11 }, R);
  assert.ok(ref.draftRate < full.draftRate, '特殊能力などを切ると指名率が下がる: ' + ref.draftRate + ' / ' + full.draftRate);
});

// ---------------------------------------------------------------------------
// 段階2：不変条件の判定（境目の値で合否が変わる）
// ---------------------------------------------------------------------------

test('judge.I1・I2：境目ちょうどは合格、外れたら不合格', () => {
  assert.equal(SIM.judge.I1(I.I1.min).pass, true);
  assert.equal(SIM.judge.I1(I.I1.max).pass, true);
  assert.equal(SIM.judge.I1(I.I1.min - 0.0001).pass, false);
  assert.equal(SIM.judge.I1(I.I1.max + 0.0001).pass, false);
  assert.equal(SIM.judge.I2(0.6, 0.8).pass, true);
  assert.equal(SIM.judge.I2(0.8, 1).pass, true);
  assert.equal(SIM.judge.I2(0.5999, 0.9).pass, false);
  assert.equal(SIM.judge.I2(0.8001, 0.9).pass, false);
  assert.equal(SIM.judge.I2(0.7, 0.7999).pass, false);
});

test('judge.I3：通常＞接待＞超接待で、それぞれ3以上の差', () => {
  assert.equal(SIM.judge.I3({ normal: 81, easy: 78, veryEasy: 75 }).pass, true);
  deq(SIM.judge.I3({ normal: 81, easy: 78, veryEasy: 75 }).value.gaps, [3, 3]);
  assert.equal(SIM.judge.I3({ normal: 81, easy: 78.01, veryEasy: 75 }).pass, false);
  assert.equal(SIM.judge.I3({ normal: 81, easy: 78, veryEasy: 75.5 }).pass, false);
  assert.equal(SIM.judge.I3({ normal: 70, easy: 78, veryEasy: 60 }).pass, false);
});

test('judge.I4：すぐ上がすぐ下より1ポイント以上低いと不合格（通常・接待の両方）', () => {
  const ok = { below: 0.3, above: 0.29 };
  assert.equal(SIM.judge.I4({ normal: ok, easy: { below: 0.8, above: 0.9 } }).pass, true);
  assert.equal(SIM.judge.I4({ normal: { below: 0.3, above: 0.2899 }, easy: ok }).pass, false);
  assert.equal(SIM.judge.I4({ normal: ok, easy: { below: 0.8, above: 0.789 } }).pass, false);
  assert.equal(SIM.judge.I4({ normal: ok }).pass, false, '接待の行がなければ不合格');
  assert.equal(SIM.judge.I4({ normal: ok, easy: { below: null, above: 0.5 } }).pass, false);
});

test('judge.I5：強豪が高い帯で最高（同点は可）、低い帯で最低', () => {
  const high = { public: 0.95, elite: 0.99, rising: 0.94, poor: 0.93 };
  const low = { public: 0.2, elite: 0.04, rising: 0.2, poor: 0.25 };
  assert.equal(SIM.judge.I5(high, low).pass, true);
  assert.equal(SIM.judge.I5(Object.assign({}, high, { public: 0.99 }), low).pass, true, '同点');
  assert.equal(SIM.judge.I5(Object.assign({}, high, { poor: 0.991 }), low).pass, false);
  assert.equal(SIM.judge.I5(high, Object.assign({}, low, { rising: 0.039 })).pass, false);
});

test('judge.I6：貧乏は中央値≦普通、上位5%≧普通（ゆれの幅 topTolerance 内は同じ）、+3以上の帯で単独の最高にならない', () => {
  const tol = Dopa.config.sim.invariants.I6.topTolerance;
  assert.equal(tol, 0.15, 'D-177 の幅');
  const pub = { p50: 64, p95: 75 };
  const bands = [{ lo: 2.5, hi: 7.5, rates: { public: 0.5, elite: 0.4, rising: 0.5, poor: 0.5 } }, { lo: 17.5, hi: 100, rates: { public: 1, elite: 1, rising: 1, poor: 1 } }];
  assert.equal(SIM.judge.I6({ p50: 64, p95: 75 }, pub, bands).pass, true);
  // 上位5%：差が −0.15 ちょうどまでは合格、それより下は不合格
  assert.equal(SIM.judge.I6({ p50: 63, p95: 74.99 }, pub, bands).pass, true, '差 −0.01 は幅の内');
  const edge = SIM.judge.I6({ p50: 63, p95: 74.85 }, pub, bands);
  assert.equal(edge.pass, true, '差 −0.15 ちょうどは合格');
  assert.ok(Math.abs(edge.value.topDiff + 0.15) < 1e-9);
  assert.equal(edge.value.topTolerance, 0.15);
  const out = SIM.judge.I6({ p50: 63, p95: 74.8499 }, pub, bands);
  assert.equal(out.pass, false, '差 −0.1501 は不合格');
  assert.equal(out.value.topOk, false);
  assert.equal(out.value.medianOk, true);
  assert.equal(SIM.judge.I6({ p50: 63, p95: 74.5 }, pub, bands).pass, false);
  // 幅は config から読む
  const wide = Dopa.createConfig({ sim: { invariants: { I6: { topTolerance: 0.6 } } } });
  assert.equal(wide.sim.invariants.I6.fromBand, C.sim.invariants.I6.fromBand);
  assert.equal(SIM.judge.I6({ p50: 63, p95: 74.5 }, pub, bands, wide).pass, true, '幅 0.6 なら差 −0.5 は合格');
  // 中央値は厳密（幅を入れない）
  const med = SIM.judge.I6({ p50: 64.01, p95: 75 }, pub, bands);
  assert.equal(med.pass, false);
  assert.equal(med.value.medianOk, false);
  assert.equal(SIM.judge.I6({ p50: 64.01, p95: 80 }, pub, bands, wide).pass, false, '上位5%に余裕があっても中央値は厳密');
  // 帯も厳密（幅を入れない）
  const worse = [{ lo: 2.5, hi: 7.5, rates: { public: 0.5, elite: 0.4, rising: 0.5, poor: 0.5001 } }];
  const r = SIM.judge.I6({ p50: 60, p95: 80 }, pub, worse);
  assert.equal(r.pass, false);
  assert.equal(r.value.bands[0].ok, false);
  assert.equal(r.value.medianOk, true);
  assert.equal(r.value.topOk, true);
});

test('judge.I7：普通と新設の差が、どこかの帯で3ポイント以上', () => {
  assert.equal(SIM.judge.I7([{ lo: 0, hi: 1, public: 0.5, rising: 0.53 }, { lo: 1, hi: 2, public: 0.5, rising: 0.5 }]).pass, true);
  assert.equal(SIM.judge.I7([{ lo: 0, hi: 1, public: 0.5, rising: 0.47 }]).pass, true, '逆向きの差も数える');
  assert.equal(SIM.judge.I7([{ lo: 0, hi: 1, public: 0.5, rising: 0.5299 }]).pass, false);
  assert.equal(SIM.judge.I7([]).pass, false, '比べられる帯がなければ不合格');
});

test('judge.I8・I9・I10：上位0.1%の割合の倍率、3連覇の人数、評価の幅', () => {
  assert.equal(SIM.judge.I8(0.1, 0.01).pass, true);
  assert.equal(SIM.judge.I8(0.0999, 0.01).pass, false);
  assert.equal(SIM.judge.I8(0.5, 0).pass, false, '全体に1人もいなければ判定できない');
  assert.equal(SIM.judge.I9(0, 100000).pass, true);
  assert.equal(SIM.judge.I9(5, 100000).pass, true);
  assert.equal(SIM.judge.I9(6, 100000).pass, false);
  assert.equal(SIM.judge.I9(6, 120000).pass, true, '10万人あたりに直す（5人）');
  assert.equal(SIM.judge.I10({ high: 72, university: 71, workUniv: 69 }).pass, true);
  assert.equal(SIM.judge.I10({ high: 72, university: 71, workUniv: 68.99 }).pass, false);
  assert.equal(SIM.judge.I10({ high: 72, university: null, workUniv: 70 }).pass, false);
});

test('stage2Plan・stage2：9行と4種類を回し、I1〜I10 をすべて判定する', () => {
  const plan = SIM.stage2Plan({ seed: 2, n: 20, nBig: 30, nSchool: 25, nI9: 40 });
  assert.equal(plan.overview.length, 9);
  const nOf = (m, b) => plan.overview.find((s) => s.mode === m && s.teammateBonus === b).n;
  assert.equal(nOf('normal', 0), 30);
  assert.equal(nOf('easy', 0), 30);
  assert.equal(nOf('normal', 0.09), 40, 'I9（I8 と同じ行）は nI9 人（D-045）');
  assert.equal(nOf('veryEasy', 0), 20);
  // nI9 が nBig より小さいときは nBig（I8 の人数を減らさない）
  assert.equal(SIM.stage2Plan({ n: 20, nBig: 30, nSchool: 25, nI9: 10 }).overview.find((s) => s.mode === 'normal' && s.teammateBonus === 0.09).n, 30);
  deq(plan.schools.map((s) => [s.forcedSchools.high, s.forcedSchoolsStrict, s.n, s.mode, s.teammateBonus]), [
    ['public', true, 25, 'normal', 0], ['elite', true, 25, 'normal', 0], ['rising', true, 25, 'normal', 0], ['poor', true, 25, 'normal', 0],
  ]);
  // 既定の人数と scale
  const d = SIM.stage2Plan({ scale: 0.5 });
  assert.equal(d.overview.find((s) => s.mode === 'veryEasy').n, C.sim.cli.stage2.n / 2);
  assert.equal(d.schools[0].n, C.sim.cli.stage2.nSchool / 2);
  assert.equal(d.overview.find((s) => s.mode === 'normal' && s.teammateBonus === 0.09).n, C.sim.cli.stage2.nI9 / 2);
  assert.ok(C.sim.cli.stage2.nI9 >= 500000, 'I9 は50万人以上で数える（D-045）');

  const overview = plan.overview.map((s) => core.sim.finish(s, core.sim.simulate(s, 0, s.n, C), C));
  const schools = {};
  for (const s of plan.schools) schools[s.forcedSchools.high] = core.sim.finish(s, core.sim.simulate(s, 0, s.n, C), C);
  const j = SIM.stage2({ overview, schools });
  deq(j.items.map((x) => x.id), ['I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7', 'I8', 'I9', 'I10']);
  for (const x of j.items) assert.equal(typeof x.result.pass, 'boolean', x.id);
  assert.equal(j.pass, j.items.every((x) => x.result.pass));
  // I1 は通常・チームメイトなしの指名率そのもの
  assert.equal(j.items[0].result.value, overview.find((r) => r.mode === 'normal' && r.teammateBonus === 0).draftRate);
  assert.throws(() => SIM.stage2({ overview: overview.slice(1), schools }), /行がありません/);
});

// ---------------------------------------------------------------------------
// 段階1：参照シミュレーションとの比較の判定
// ---------------------------------------------------------------------------

function row(mode, b, rate, p99, routes) {
  const r = { mode, teammateBonus: b, draftRate: rate, finalOverall: { p99 }, routes: {} };
  for (const k of core.sim.ROUTE_KEYS) r.routes[k] = { count: 0, meanOverall: 0 };
  Object.assign(r.routes, routes || {});
  return r;
}

test('stage1：3基準の境目（指名率2pt、ルート別の平均総合1.5、上位1% 2）', () => {
  const T = C.sim.stage1;
  const many = T.minRouteCount;
  const routes = (v) => ({ high: { count: many, meanOverall: v }, university: { count: many, meanOverall: 68 } });
  const ref = [row('normal', 0, 0.35, 78, routes(64))];
  let r = SIM.stage1([row('normal', 0, 0.37, 80, routes(65.5))], ref);
  assert.equal(r.pass.draftRate, true);
  assert.equal(r.pass.routeOverall, true);
  assert.equal(r.pass.p99, true);
  assert.equal(r.pass.all, true);
  r = SIM.stage1([row('normal', 0, 0.3701, 80.01, routes(65.51))], ref);
  deq([r.pass.draftRate, r.pass.routeOverall, r.pass.p99, r.pass.all], [false, false, false, false]);
  r = SIM.stage1([row('normal', 0, 0.33, 76, routes(62.5))], ref);
  deq([r.pass.draftRate, r.pass.routeOverall, r.pass.p99], [true, true, true], '負の差も同じ幅');
  // 両方とも人数の少ないルートは対象外（null）で、合否に入れない
  const fewRoutes = (n) => ({ high: { count: n, meanOverall: 99 }, university: { count: many, meanOverall: 68 } });
  const fewRef = [row('normal', 0, 0.35, 78, fewRoutes(many - 1))];
  r = SIM.stage1([row('normal', 0, 0.35, 78, fewRoutes(many - 1))], fewRef);
  let hi = r.routeOverall.find((x) => x.route === 'high');
  assert.equal(hi.pass, null);
  assert.equal(hi.diff, null);
  assert.equal(r.pass.routeOverall, true);
  // 片方だけ少ない（エンジン側でルートがほとんど消えた、または参照側が少ない）は不合格（T-308）
  for (const [engineCount, refCount] of [[many - 1, many], [0, many], [many, many - 1], [many, 0]]) {
    const label = 'エンジン ' + engineCount + '人・参照 ' + refCount + '人';
    r = SIM.stage1([row('normal', 0, 0.35, 78, fewRoutes(engineCount))], [row('normal', 0, 0.35, 78, fewRoutes(refCount))]);
    hi = r.routeOverall.find((x) => x.route === 'high');
    assert.equal(hi.pass, false, label);
    assert.equal(hi.diff, null, label);
    assert.equal(r.pass.routeOverall, false, label);
    assert.equal(r.pass.all, false, label);
  }
  // 両方とも0人（そのルートに誰もいない）は対象外
  r = SIM.stage1([row('normal', 0, 0.35, 78, fewRoutes(0))], [row('normal', 0, 0.35, 78, fewRoutes(0))]);
  assert.equal(r.routeOverall.find((x) => x.route === 'high').pass, null);
  assert.equal(r.pass.routeOverall, true);
  assert.throws(() => SIM.stage1([row('easy', 0, 0.5, 70)], ref), /参照シミュレーションの行がありません/);
});
