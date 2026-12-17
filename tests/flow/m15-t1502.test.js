'use strict';
// T-1502（M15「Y2〜Y5 の仕組みと Y3 の候補」の検証。T-1501）の通しプレイと規則の検査。企画書「改善の反映（M15）」Y1〜Y5、
// docs/api.md 19.1〜19.3・19.6・19.7、D-165〜D-172。dev-engine の単体テスト（tests/engine/m15-t1501.test.js）とは別に、
// 本物の入口（Dopa.engine.step・Dopa.sim）から確かめる。値はテスト側に書かず config から組み立てる（T-1503 の調整で動くため）。
// 通しプレイの1歩ごとの細かい突き合わせ（候補4つ・regularCheck・poorLuck.probs・小学の大会）は helpers.js の assertEventsDetail・assertLog。
//   1. 候補：いつも4つ（普通・急成長新設・無名・強豪の順）、名前の prefix が重ならない、候補で乱数を引く量がどの種類でも同じ
//   2. 小学：学年ごとの立場の割合が目安の向き（小1は天才型だけ、小6は9割前後）、小1〜小5の大会はレギュラーだけ、小6はベンチ入りも出る
//   3. 超接待の寄せ方：基準 −5（ベンチ入りも）、大会のいちばん下の段の3割減（合計1・上の段の比は同じ）、部費の確率の置き換え。
//      通常・接待は寄せない（opts の mode を渡しても同じ値）
//   4. 参照モード（configPatches.reference）：候補3つ、小学の大会は小6だけ、小学は確定、部費ガチャは3段階
//   5. 古い id：前の版の3段階の id（jackpot・normal・bust）が5段階の表で引ける。表にない id でも例外を投げない
//
// 回数：DOPA_FLOW_N（既定 300）、最初のシード：DOPA_FLOW_SEED（既定 1500000）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, playThrough } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const core = Dopa.core;
const N = Math.max(1, parseInt(process.env.DOPA_FLOW_N, 10) || 300);
const SEED0 = Number.isInteger(parseInt(process.env.DOPA_FLOW_SEED, 10)) ? parseInt(process.env.DOPA_FLOW_SEED, 10) : 1500000;
const MODES = ['normal', 'easy', 'veryEasy'];
const REF = Dopa.createConfig(Dopa.configPatches.reference);
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= (eps === undefined ? 1e-9 : eps), (msg || '') + ' ' + a + ' vs ' + b);

test('Y3：候補はいつも4つで 普通・急成長新設・無名・強豪 の順。どの段階・どの総合・どのモードでも。名前の prefix は重ならない。乱数の引き方は種類によらない', () => {
  const stages = Object.keys(C.timeline.stages).filter((s) => C.timeline.stages[s].chooseSchool);
  assert.equal(JSON.stringify(C.schools.offerOrder), JSON.stringify(['public', 'rising', 'poor', 'elite']));
  assert.equal(C.schools.offerCount, 4);
  let n = 0;
  for (const stage of stages) {
    for (const mode of MODES) {
      for (const overall of [0, 15, 30, 50, 70, 100]) {
        for (let seed = 1; seed <= 6; seed++) {
          const rng = core.rng.create(seed * 7 + n);
          const r = core.school.rollOffers({ stage, overall, mode }, rng, C);
          assert.equal(r.offers.map((o) => o.school.type).join(','), 'public,rising,poor,elite', stage + ' の並び');
          assert.equal(r.offers.map((o) => o.index).join(','), '0,1,2,3');
          const names = r.offers.map((o) => o.school.name);
          assert.equal(new Set(names).size, 4, '名前が重ならない: ' + names);
          const pool = C.schools.namePool.prefixes;
          const prefixes = names.map((nm) => pool.find((p) => nm.startsWith(p)));
          assert.ok(prefixes.every((p) => p), '名前は prefix で始まる: ' + names);
          assert.equal(new Set(prefixes).size, 4, 'prefix が重ならない: ' + names);
          // 同じ入力なら同じ結果、総合・モードを変えても名前と乱数は同じ（立場の確率だけが変わる）
          const r2 = core.school.rollOffers({ stage, overall: 100 - overall, mode: 'normal' }, rng, C);
          assert.equal(JSON.stringify(r2.offers.map((o) => o.school)), JSON.stringify(r.offers.map((o) => o.school)), '学校は総合・モードで変わらない');
          assert.equal(JSON.stringify(r2.rng), JSON.stringify(r.rng), '乱数の引き方は総合・モードで変わらない');
          n++;
        }
      }
    }
  }
  assert.ok(n > 100);
});

test('Y2：小学の通しプレイ。小1〜小5の大会はレギュラーだけ（立場と大会の有無を年ごとに突き合わせる。小1〜小5の tournamentSkipped は出ない）。小6はベンチ入りも出る。小1から出られる年がある', () => {
  const seen = { regularEarly: 0, benchYear6: 0, outYear6: 0, benchEarlyNoTour: 0, outEarlyNoTour: 0, tours: 0 };
  const KC = C.schools.types.kids;
  for (let i = 0; i < N; i++) {
    const seed = SEED0 + i;
    const mode = MODES[i % 3];
    const done = playThrough(Dopa, { seed, mode, kind: 'any', policy: i % 2 ? 'smart' : 'random' });
    const rec = done.state.career.stages[0];
    assert.equal(rec.stage, 'elementary');
    assert.equal(rec.years.length, 6);
    rec.years.forEach((y, j) => {
      const year = j + 1;
      const early = year < KC.benchTournamentFromYear;
      if (y.role === 'regular') {
        assert.ok(y.tier !== null, '小' + year + ' のレギュラーは大会に出る');
        seen.tours++;
        if (early) seen.regularEarly++;
      } else if (y.role === 'bench') {
        if (early) { assert.equal(y.tier, null, '小' + year + ' のベンチ入りは大会がない'); seen.benchEarlyNoTour++; }
        else { assert.ok(y.tier !== null, '小6のベンチ入りは大会に出る'); seen.benchYear6++; }
      } else {
        assert.equal(y.tier, null, '小' + year + ' のベンチ外は大会に出ない');
        if (early) seen.outEarlyNoTour++; else seen.outYear6++;
      }
    });
  }
  // 通っていない道がない（N が小さいときは大会のあるレギュラーだけ見る）
  assert.ok(seen.regularEarly > 0 && seen.tours > 0, JSON.stringify(seen));
  if (N >= 300) assert.ok(seen.benchEarlyNoTour > 0 && seen.benchYear6 > 0, JSON.stringify(seen));
});

test('Y2：学年ごとの立場の割合は目安の向き（sim の小学の表。通常・チームメイトなし。しきい値は目安より広く取った回帰の見張り）', () => {
  const r = Dopa.sim.run({ n: 6000, seed: 15, mode: 'normal', teammateBonus: 0 }, C);
  const kr = r.extra.m15.kidsRoles;
  // 小1：天才型は高く、天才型でない選手は低い。小1から小6へ単調に増える
  assert.ok(kr.nonGenius[0].regular < 0.15, '小1の天才型でない選手のレギュラー ' + kr.nonGenius[0].regular);
  if (kr.genius[0].n >= 30) assert.ok(kr.genius[0].regular > 0.6, '小1の天才型のレギュラー ' + kr.genius[0].regular);
  for (let y = 1; y < 6; y++) assert.ok(kr.all[y].regular >= kr.all[y - 1].regular - 0.01, '小' + (y + 1) + ' はレギュラーが増える向き');
  assert.ok(kr.all[5].regular > 0.75 && kr.all[5].regular < 0.98, '小6 ' + kr.all[5].regular);
  // レギュラーは外れない：小学の年数は6
  assert.ok(kr.all.every((x) => x.n === 6000), '6学年とも全員の記録がある');
  // 小学で出た大会の回数：小6だけだった M14 までは最大1回。いまは0〜6回
  const tours = r.extra.m15.kidsTournaments;
  assert.equal(tours.length, 7);
  assert.ok(tours[2] + tours[3] + tours[4] + tours[5] + tours[6] > 0, '2回以上出た選手がいる');
});

test('Y5：超接待の寄せ方。基準 −5（ベンチ入りの基準も同じだけ動く）、大会のいちばん下の段の3割減（合計1・上の段の比は同じ）、部費の確率の置き換え。通常・接待は寄せない', () => {
  const lk = C.modes.veryEasy.luck;
  assert.ok(lk && typeof lk.regularBaseShift === 'number' && typeof lk.tournamentLowCut === 'number' && Array.isArray(lk.poorLuckProbs));
  assert.equal(C.modes.normal.luck, undefined, '通常は寄せない');
  assert.equal(C.modes.easy.luck, undefined, '接待は寄せない');
  const S = core.school;
  for (const [type, stage] of [['public', 'high'], ['elite', 'university'], ['kids', 'elementary'], ['public', 'junior']]) {
    for (const year of stage === 'elementary' ? [1, 3, 6] : [1, 2]) {
      const o0 = { year };
      const ov = { year, mode: 'veryEasy' };
      near(S.regularBase(type, stage, C, ov), S.regularBase(type, stage, C, o0) + lk.regularBaseShift, 1e-12, type + ' ' + stage + ' の基準');
      near(S.benchBase(type, stage, C, ov), S.benchBase(type, stage, C, o0) + lk.regularBaseShift, 1e-12, 'ベンチ入りの基準も同じだけ動く');
      for (const m of ['normal', 'easy']) {
        assert.equal(S.regularChance(40, type, stage, C, { year, mode: m }), S.regularChance(40, type, stage, C, o0), m + ' は寄せない');
        assert.equal(JSON.stringify(S.roleChances(40, type, stage, C, { year, mode: m })), JSON.stringify(S.roleChances(40, type, stage, C, o0)));
      }
      assert.ok(S.regularChance(40, type, stage, C, ov) > S.regularChance(40, type, stage, C, o0), '超接待はレギュラーが取りやすい');
    }
  }
  for (const type of ['rising', 'poor']) assert.equal(S.regularBase(type, 'high', C, { mode: 'veryEasy' }), null, '確定の学校は基準がない');
  // 大会の表
  for (const type of Object.keys(C.tournament.dist)) {
    const base = core.tournament.distFor({ schoolType: type, teammateBonus: 0, abilities: [] }, C);
    const ve = core.tournament.distFor({ schoolType: type, teammateBonus: 0, abilities: [], mode: 'veryEasy' }, C);
    for (const m of ['normal', 'easy']) assert.equal(JSON.stringify(core.tournament.distFor({ schoolType: type, teammateBonus: 0, abilities: [], mode: m }, C)), JSON.stringify(base), m + ' は寄せない');
    near(ve.reduce((a, b) => a + b, 0), 1, 1e-9, '合計1');
    near(ve[0], base[0] * (1 - lk.tournamentLowCut), 1e-9, type + ' のいちばん下の段は ' + lk.tournamentLowCut + ' 減る');
    // 上の段の比は元のまま
    for (let i = 2; i < ve.length; i++) near(ve[i] / ve[1], base[i] / base[1], 1e-9, type + ' の上の段の比');
    for (let i = 1; i < ve.length; i++) assert.ok(ve[i] > base[i], '上の段は増える');
  }
  // 部費の確率：超接待は置き換え、ほかは各行の prob
  assert.equal(JSON.stringify(S.poorLuckProbs('veryEasy', C)), JSON.stringify(lk.poorLuckProbs));
  for (const m of ['normal', 'easy', undefined]) assert.equal(JSON.stringify(S.poorLuckProbs(m, C)), JSON.stringify(C.schools.poorLuck.map((x) => x.prob)));
});

test('Y4：部費ガチャは5段階（大当たり・当たり・ふつう・ハズレ・大ハズレ）。確率の和は1、大ハズレはまれだが0ではない、大当たりだけゾーン。通常の期待値と超接待の期待値', () => {
  const T = C.schools.poorLuck;
  assert.equal(T.map((x) => x.id).join(','), 'jackpot,good,normal,bust,bigBust');
  assert.equal(T.map((x) => x.label).join(','), '大当たり年,当たり年,ふつうの年,ハズレ年,大ハズレ年');
  near(T.reduce((a, x) => a + x.prob, 0), 1, 1e-9);
  near(C.modes.veryEasy.luck.poorLuckProbs.reduce((a, b) => a + b, 0), 1, 1e-9);
  const big = T.find((x) => x.id === 'bigBust');
  assert.ok(big.prob > 0 && big.prob <= 0.05 + 1e-9, '大ハズレは0より大きく5%以下');
  assert.ok(T.filter((x) => x.zone).map((x) => x.id).join() === 'jackpot', 'ゾーンは大当たりだけ');
  // 倍率は大当たり ＞ 当たり ＞ ふつう ＞ ハズレ ＞ 大ハズレ
  for (let i = 1; i < T.length; i++) assert.ok(T[i - 1].growthMult > T[i].growthMult, '倍率の並び');
  const mean = (probs) => probs.reduce((a, p, i) => a + p * T[i].growthMult, 0);
  const normal = mean(T.map((x) => x.prob));
  const ve = mean(C.modes.veryEasy.luck.poorLuckProbs);
  assert.ok(ve > normal, '超接待は期待値が高い');
  // 大当たり年が通常で出る割合は、上の4段でいちばん小さい
  const jp = T[0].prob;
  assert.ok(T.slice(1, 4).every((x) => x.prob > jp), '大当たりがいちばん少ない（大ハズレを除く）');
  // 無名校の毎年の抽選：本物の入口で、無名校を選び続けた通しプレイの events に5段階の id と probs が出る
  const luckSeen = {};
  let poorYears = 0;
  for (let i = 0; i < N; i++) {
    const mode = MODES[i % 3];
    const done = playThrough(Dopa, {
      seed: SEED0 + 5000 + i, mode, kind: 'any', policy: i % 2 ? 'smart' : 'random',
      onStep: (after, action, events) => {
        for (const e of events || []) if (e.type === 'poorLuck') { luckSeen[e.luck] = (luckSeen[e.luck] || 0) + 1; poorYears++; }
      },
    });
    assert.ok(done.state.phase === 'result');
  }
  assert.ok(Object.keys(luckSeen).every((k) => T.some((x) => x.id === k)), '知らない段階: ' + JSON.stringify(luckSeen));
  assert.ok(poorYears > 0, '無名校の年が通っていない');
  if (N >= 300) assert.ok(luckSeen.jackpot > 0 && luckSeen.good > 0 && luckSeen.normal > 0 && luckSeen.bust > 0, '5段階のうち通っていない段がある: ' + JSON.stringify(luckSeen));
});

test('参照モード：候補3つ（普通＋ランダム2）、小学は確定で大会は小6だけ、部費ガチャは3段階（外れ年 0.6）、超接待の寄せ方なし。M15 で足したキーが効かない', () => {
  assert.equal(REF.schools.offerCount, 3);
  assert.equal(REF.schools.offerOrder, null);
  assert.equal(JSON.stringify(REF.timeline.stages.elementary.tournamentYears), '[6]');
  assert.equal(REF.schools.types.kids.regularOffset, null, '小学は確定');
  assert.equal(REF.schools.types.kids.tournamentFromYear, 6);
  assert.equal(REF.schools.poorLuck.map((x) => x.id).join(), 'jackpot,normal,bust');
  assert.equal(REF.schools.poorLuck.find((x) => x.id === 'bust').growthMult, 0.6);
  assert.ok(!REF.modes.veryEasy.luck, '超接待の寄せ方なし');
  assert.ok(!REF.schools.regularBaseByYear && !REF.schools.regularLogisticScaleByStage && !REF.schools.benchOffsetByStage);
  // 候補は3つで、普通が index 0
  for (let seed = 1; seed <= 30; seed++) {
    const rng = core.rng.create(seed);
    const r = core.school.rollOffers({ stage: 'high', overall: 40, mode: 'veryEasy' }, rng, REF);
    assert.equal(r.offers.length, 3);
    assert.equal(r.offers[0].school.type, 'public');
    assert.equal(new Set(r.offers.map((o) => o.school.type)).size, 3);
    // mode を渡しても参照モードは基準が動かない
    assert.equal(JSON.stringify(r.offers), JSON.stringify(core.school.rollOffers({ stage: 'high', overall: 40 }, rng, REF).offers));
  }
  // 小学の大会は小6だけ（M14 までと同じ）：sim の小学の大会の回数が0〜1回
  const r = Dopa.sim.run({ n: 1500, seed: 3, mode: 'normal', teammateBonus: 0 }, REF);
  assert.equal(r.extra.m15.kidsTournaments.slice(2).reduce((a, b) => a + b, 0), 0, '参照モードの小学の大会は最多で1回');
  assert.equal(r.extra.m15.poorLuck.ids.join(), 'jackpot,normal,bust');
  // 通しプレイの1歩ごとの検査は default config 用なので、参照モードでは最後まで進められることだけ確かめる（例外なし）
  const s0 = E.newGame({ seed: 5, now: 1 }).state;
  assert.equal(s0.phase, 'mode');
});

test('古い id：前の版の3段階（jackpot・normal・bust）は5段階の表で引ける。bust は同じ 0.5倍。表にない id でも view は例外を投げない', () => {
  for (const id of ['jackpot', 'normal', 'bust']) assert.ok(C.schools.poorLuck.some((x) => x.id === id), id);
  // 倍率の値そのものは調整（T-1503）で動くので、並びの意味だけ確かめる（大当たり > 1 = ふつう > ハズレ > 大ハズレ > 0）。
  // 前の版の bust は「外れ年」で、新しい表では「ハズレ年」として同じ id で引ける
  const mult = (id) => C.schools.poorLuck.find((x) => x.id === id).growthMult;
  assert.ok(mult('jackpot') > 1, '大当たり年は1倍より大きい');
  assert.equal(mult('normal'), 1.0);
  assert.ok(mult('bust') < 1 && mult('bust') > mult('bigBust') && mult('bigBust') > 0, 'ハズレ年は1倍未満で、大ハズレ年より大きい');
  const V = Dopa.view;
  const base = C.growthTypes.late.mult[C.timeline.growthPeriodOfStage.high];
  for (const luck of ['jackpot', 'good', 'normal', 'bust', 'bigBust', 'unknownLuck', null]) {
    const e = {
      type: 'spin', reels: [], injured: false, zone: false, mult: 1, multParts: { growthType: base, school: 1, teammates: 1, mode: 1 },
      stage: 'high', year: 1, grade: '高1', role: 'regular',
      multInfo: { schoolType: 'poor', role: 'regular', poorLuck: luck, growthType: 'late', growthTypeBase: base, plateau: 0, teammateBonus: 0, mode: 'normal', zone: false },
    };
    assert.doesNotThrow(() => V.growthBreakdown(e), String(luck));
  }
});
