'use strict';
// T-105：進路とドラフト（src/engine/draft.js）
// 企画書：能力値システム（総合とスカウト評価）、進路とドラフト（フローチャート、指名ライン）、難易度モード（指名ライン）、
//         バランス設計（社会人ルートが有利になりすぎない仕掛け：伸びしろ補正）
// 決定：D-001（指名漏れの補正 −5）、D-002（指名順位）、D-003（架空の12球団）、D-016（出なかった段階）、
//       D-024（接待・超接待は補正なし）、D-026（節目の抽選はドラフトの前）
// docs/api.md 4節 DraftResult、7節 ドラフト、8節 draft・routeDecided・gameEnded、9節 ScoutBreakdown・draftChance、
//   11節 potentialAdjust、16節 draft.teams・draft.routeLabels
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const REF = Dopa.createConfig(Dopa.configPatches.reference);
// 確率を 0 か 1 に寄せる config（ラインより上なら必ず指名、下なら必ず指名漏れ）。経路のテスト用
const SHARP = Dopa.createConfig({ draft: { logisticScale: 1e-9 } });
const R = Dopa.core.rng;
const D = Dopa.core.draft;

const EPS = 1e-9;
const KINDS = ['high', 'workHigh', 'university', 'workUniv'];
const MODES = ['normal', 'easy', 'veryEasy'];

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

function batterStats(values) {
  const out = {};
  C.player.stats.batter.forEach((s, i) => (out[s] = values[i]));
  return out;
}

function flatStats(kind, v) {
  const out = {};
  for (const s of C.player.stats[kind]) out[s] = v;
  return out;
}

function makePlayer(stats, abilityIds) {
  return {
    id: 'ptest',
    name: 'テスト',
    kind: Object.keys(stats).length === C.player.stats.pitcher.length ? 'pitcher' : 'batter',
    stats,
    abilities: (abilityIds || []).map((id) => ({ id, kind: Dopa.core.abilities.kindOf(id), source: 'start', from: null, stage: null, year: 0 })),
  };
}

function makeRecord(stage, schoolType, bestTier) {
  return {
    stage,
    school: { type: schoolType, stage, name: '架空学園', label: 'ラベル' },
    regularYear: bestTier >= 0 ? 1 : null,
    years: [],
    bestTier,
    tournamentScout: null,
    draft: null,
  };
}

// ---------------------------------------------------------------------------
// 総合とスカウト評価の内訳
// ---------------------------------------------------------------------------

test('総合は全能力の平均、上位2能力の平均は大きい順の2つ', () => {
  const st = batterStats([60, 80, 50, 40, 70, 30]);
  assert.equal(D.overall(st), 55);
  assert.equal(D.topAverage(st, 2), 75);
  assert.equal(D.topAverage(flatStats('pitcher', 33.5), 2), 33.5);
  assert.throws(() => D.overall({}), /能力/);
});

test('スカウト評価の内訳：平均×0.5 + 上位2×0.5 + 大会の実績 + 学校 + 特殊能力', () => {
  const stats = batterStats([60, 80, 50, 40, 70, 30]);
  // 才 +0.5、スカウト注目株 +1+2、本番に弱い −1 → +2.5
  const sb = D.scoutBreakdown(
    { stats, abilities: ['talent:power', 'scoutFavorite', 'chokes'], bestTier: 3, schoolType: 'elite' },
    C
  );
  assert.equal(sb.average, 55);
  assert.equal(sb.top2, 75);
  assert.equal(sb.base, 65);
  assert.equal(sb.tournament, C.tournament.tiers[3].scout); // 全国ベスト8 = 3
  assert.equal(sb.tournament, 3);
  assert.equal(sb.school, C.schools.types.elite.scout); // 強豪 = 2
  assert.equal(sb.school, 2);
  assert.equal(sb.abilities, 2.5);
  assert.equal(sb.total, 65 + 3 + 2 + 2.5);
  assert.deepEqual(json(Object.keys(sb)), ['average', 'top2', 'base', 'tournament', 'school', 'abilities', 'total']);
  // AbilityEntry の配列でも同じ
  const sb2 = D.scoutBreakdown({ stats, abilities: makePlayer(stats, ['talent:power', 'scoutFavorite', 'chokes']).abilities, bestTier: 3, schoolType: 'elite' }, C);
  assert.deepEqual(sb2, sb);
});

test('スカウト評価：貧乏校は大会の実績が2倍（下剋上）、学校の補正は種類どおり', () => {
  const stats = flatStats('batter', 50);
  const poor = D.scoutBreakdown({ stats, abilities: [], bestTier: 2, schoolType: 'poor' }, C);
  assert.equal(poor.tournament, C.tournament.tiers[2].scout * C.tournament.upset.scoutMult); // 2 × 2
  assert.equal(poor.school, 0);
  for (const type of ['public', 'elite', 'rising', 'poor']) {
    const sb = D.scoutBreakdown({ stats, abilities: [], bestTier: 4, schoolType: type }, C);
    assert.equal(sb.school, C.schools.types[type].scout, type);
  }
  // 地方で敗退（段0）でも出ていれば 0（−3 ではない）
  assert.equal(D.scoutBreakdown({ stats, abilities: [], bestTier: 0, schoolType: 'public' }, C).tournament, 0);
});

test('スカウト評価：一度も大会に出なかった段階は −3、学校の補正は足す（D-016）。参照モードは学校を足さない', () => {
  const stats = flatStats('batter', 50);
  const sb = D.scoutBreakdown({ stats, abilities: [], bestTier: -1, schoolType: 'elite' }, C);
  assert.equal(sb.tournament, -3);
  assert.equal(sb.tournament, C.scout.noTournamentPenalty);
  assert.equal(sb.school, 2);
  assert.equal(sb.total, 50 - 3 + 2);
  const ref = D.scoutBreakdown({ stats, abilities: [], bestTier: -1, schoolType: 'elite' }, REF);
  assert.equal(ref.tournament, -3);
  assert.equal(ref.school, 0);
  assert.equal(ref.total, 47);
  // 出ていれば参照モードでも学校を足す
  assert.equal(D.scoutBreakdown({ stats, abilities: [], bestTier: 1, schoolType: 'elite' }, REF).school, 2);
});

test('スカウト評価：大会の実績と学校は「いまの段階（ドラフトのある段階）」の記録だけを使う', () => {
  const stats = flatStats('batter', 60);
  const player = makePlayer(stats, []);
  // 中学で強豪・全国優勝、高校は普通・地方ベスト8 → 高校ドラフトは高校の 1 と 0 だけ
  const state = {
    player,
    career: { stages: [makeRecord('elementary', 'kids', 0), makeRecord('junior', 'elite', 4), makeRecord('high', 'public', 1)] },
  };
  const sb = D.scoutBreakdownOfState(state, C);
  assert.equal(sb.tournament, 1);
  assert.equal(sb.school, 0);
  assert.equal(sb.total, 60 + 1 + 0);
  // 大卒社会人のドラフト：大学（強豪・全国優勝）の実績は持ち越さない。社会人の段階で一度も出ていなければ −3
  const state2 = {
    player,
    career: { stages: [makeRecord('high', 'elite', 4), makeRecord('university', 'elite', 4), makeRecord('workUniv', 'rising', -1)] },
  };
  const sb2 = D.scoutBreakdownOfState(state2, C);
  assert.equal(sb2.tournament, -3);
  assert.equal(sb2.school, C.schools.types.rising.scout);
  // decide も同じ値を使う
  const res = D.decide({ kind: 'workUniv', mode: 'normal', player, record: state2.career.stages[2] }, R.create(1), C);
  assert.deepEqual(res.result.scout, sb2);
  // 段階が終わったときに確定する大会の実績（stageEnded の tournamentScout）と同じ値
  for (const [type, best] of [['poor', 3], ['elite', -1], ['public', 0], ['rising', 4]]) {
    const ended = Dopa.core.tournament.endStage(makeRecord('high', type, best), C);
    const s = D.scoutBreakdownOfState({ player, career: { stages: [ended.record] } }, C);
    assert.equal(s.tournament, ended.event.tournamentScout, type + ' ' + best);
  }
});

test('スカウト評価：節目で得た特殊能力も入る（D-026。選手の今の特殊能力を使う）', () => {
  const stats = flatStats('batter', 60);
  const rec = makeRecord('high', 'public', 2);
  const before = D.scoutBreakdownOfState({ player: makePlayer(stats, []), career: { stages: [rec] } }, C);
  const after = D.scoutBreakdownOfState({ player: makePlayer(stats, ['bigStage']), career: { stages: [rec] } }, C);
  assert.equal(after.abilities - before.abilities, C.abilities.rare.bigStage.scout);
  assert.equal(after.total - before.total, C.abilities.rare.bigStage.scout);
});

test('スカウト評価：状態がまだないときはエラー', () => {
  assert.throws(() => D.scoutBreakdownOfState({ player: null, career: null }, C), /選手/);
  assert.throws(() => D.scoutBreakdownOfState({ player: makePlayer(flatStats('batter', 1)), career: null }, C), /段階/);
});

// ---------------------------------------------------------------------------
// 指名ラインと確率
// ---------------------------------------------------------------------------

test('指名ライン：高校77・高卒社会人73・大学81・大卒社会人86。接待−12、超接待−18（T-501、D-045）', () => {
  const expect = { high: 77, workHigh: 73, university: 81, workUniv: 86 };
  const shift = { normal: 0, easy: -12, veryEasy: -18 };
  for (const k of KINDS) for (const m of MODES) assert.equal(D.line(k, m, C), expect[k] + shift[m], k + ' ' + m);
  assert.equal(C.draft.ages.high, 18);
  assert.equal(C.draft.ages.workHigh, 21);
  assert.equal(C.draft.ages.university, 22);
  assert.equal(C.draft.ages.workUniv, 24);
  assert.throws(() => D.line('pro', 'normal', C), /ドラフトの種類/);
  assert.throws(() => D.line('high', 'hard', C), /モード/);
});

test('指名確率：ラインちょうど50%、+5で約90%、−5で約10%（対称で単調）', () => {
  for (const k of KINDS) {
    for (const m of MODES) {
      const L = D.line(k, m, C);
      assert.ok(Math.abs(D.chance(L, k, m, C) - 0.5) < EPS, k + ' ' + m);
      const up = D.chance(L + 5, k, m, C);
      const down = D.chance(L - 5, k, m, C);
      assert.ok(up >= 0.85 && up <= 0.93, `+5: ${up}`);
      assert.ok(down >= 0.07 && down <= 0.15, `-5: ${down}`);
      assert.ok(Math.abs(up + down - 1) < EPS);
    }
  }
  // 参照シミュレーションの lg(x, L, 2.5) と同じ
  assert.ok(Math.abs(D.chance(C.draft.lines.high + 5, 'high', 'normal', C) - 1 / (1 + Math.exp(-5 / 2.5))) < EPS);
  let prev = -1;
  for (let s = 50; s <= 100; s += 0.5) {
    const p = D.chance(s, 'university', 'normal', C);
    assert.ok(p > prev);
    prev = p;
  }
});

test('指名確率：モードの補正でラインが下がる（同じ評価なら接待・超接待のほうが指名されやすい）', () => {
  // 高校のライン + 接待の補正ちょうどで50%、+ 超接待の補正ちょうどで50%（値は config から。T-501 で調整する値のため）
  const easyShift = C.modes.easy.draftLineShift;
  const veryEasyShift = C.modes.veryEasy.draftLineShift;
  assert.ok(easyShift < 0 && veryEasyShift < easyShift);
  assert.ok(Math.abs(D.chance(C.draft.lines.high + easyShift, 'high', 'easy', C) - 0.5) < EPS);
  assert.ok(Math.abs(D.chance(C.draft.lines.high + veryEasyShift, 'high', 'veryEasy', C) - 0.5) < EPS);
  for (const k of KINDS) {
    const n = D.chance(70, k, 'normal', C);
    const e = D.chance(70, k, 'easy', C);
    const v = D.chance(70, k, 'veryEasy', C);
    assert.ok(n < e && e < v, k);
    assert.ok(Math.abs(e - D.chance(70 - easyShift, k, 'normal', C)) < EPS, k);
  }
});

test('指名の判定：指名される割合が確率どおり（ちょうど・±5）', () => {
  const n = 20000;
  for (const [offset, label] of [[0, 'ちょうど'], [5, '+5'], [-5, '-5']]) {
    // 評価 = 平均 + 大会 + 学校 になるように能力を合わせる（普通、段1 → +1）
    const target = D.line('high', 'normal', C) + offset;
    const p = makePlayer(flatStats('batter', target - 1), []);
    const rec = makeRecord('high', 'public', 1);
    let rng = R.create(7 + offset);
    let count = 0;
    for (let i = 0; i < n; i++) {
      const res = D.decide({ kind: 'high', mode: 'normal', player: p, record: rec }, rng, C);
      rng = res.rng;
      if (res.result.drafted) count++;
    }
    assertRate(count, n, D.chanceOfMargin(offset, C), label);
  }
});

// ---------------------------------------------------------------------------
// 指名順位（D-002）
// ---------------------------------------------------------------------------

test('指名順位：+8以上1位、+5以上2位、+3以上3位、+1以上4位、−1以上5位、−3以上6位、それ未満は育成', () => {
  const cases = [
    [20, 1], [8, 1], [7.999, 2], [5, 2], [4.999, 3], [3, 3], [2.999, 4], [1, 4], [0.999, 5],
    [0, 5], [-1, 5], [-1.001, 6], [-3, 6], [-3.001, 'development'], [-20, 'development'],
  ];
  for (const [m, rank] of cases) assert.equal(D.rankFor(m, C), rank, String(m));
  assert.equal(D.DEVELOPMENT, 'development');
});

test('指名順位：decide の順位は「スカウト評価 − ライン（モード補正後）」で決まる', () => {
  for (const mode of MODES) {
    for (const [offset, rank] of [[8, 1], [5.5, 2], [3, 3], [1.2, 4], [-1, 5], [-3, 6], [-3.5, 'development']]) {
      const target = D.line('university', mode, C) + offset;
      const p = makePlayer(flatStats('batter', target - 3), []); // 強豪の段1（+1）と学校（+2）
      const rec = makeRecord('university', 'elite', 1);
      // 指名されるシードを探す（確率が低い順位でも、何回か試せば指名される）
      let rng = R.create(100);
      let res;
      for (let i = 0; i < 500; i++) {
        res = D.decide({ kind: 'university', mode, player: p, record: rec }, rng, C);
        rng = res.rng;
        if (res.result.drafted) break;
      }
      assert.ok(res.result.drafted, mode + ' ' + offset);
      assert.ok(Math.abs(res.result.scout.total - res.result.line - offset) < EPS);
      assert.equal(res.result.rank, rank, mode + ' ' + offset);
      assert.equal(res.events[1].draftRank, rank);
    }
  }
});

// ---------------------------------------------------------------------------
// 進路（指名漏れの行き先）
// ---------------------------------------------------------------------------

test('進路：高校で指名漏れなら、総合50ちょうど以上で大学、未満で高卒社会人', () => {
  assert.deepEqual(json(D.nextRoute('high', 50, C)), { next: 'university', threshold: 50 });
  assert.deepEqual(json(D.nextRoute('high', 50.0001, C)), { next: 'university', threshold: 50 });
  assert.deepEqual(json(D.nextRoute('high', 49.9999, C)), { next: 'workHigh', threshold: 50 });
  assert.deepEqual(json(D.nextRoute('high', 10, C)), { next: 'workHigh', threshold: 50 });
  assert.equal(C.draft.universityThreshold, 50);
});

test('進路：大学で指名漏れなら大卒社会人、社会人で指名漏れなら引退（null）', () => {
  assert.deepEqual(json(D.nextRoute('university', 30, C)), { next: 'workUniv', threshold: null });
  assert.deepEqual(json(D.nextRoute('university', 90, C)), { next: 'workUniv', threshold: null });
  assert.deepEqual(json(D.nextRoute('workHigh', 90, C)), { next: null, threshold: null });
  assert.deepEqual(json(D.nextRoute('workUniv', 90, C)), { next: null, threshold: null });
  // 行き先の段階は年表にあり、その段階のドラフトは同じ名前
  for (const n of ['university', 'workHigh', 'workUniv']) assert.equal(C.timeline.stages[n].draft, n);
});

function decideSharp(kind, statValue, schoolType, bestTier, mode) {
  const player = makePlayer(flatStats('batter', statValue), []);
  const record = makeRecord(kind, schoolType || 'public', bestTier === undefined ? 0 : bestTier);
  return D.decide({ kind, mode: mode || 'normal', player, record }, R.create(42), SHARP);
}

test('ルート：高卒で指名 → draft、gameEnded（route high）', () => {
  const res = decideSharp('high', 90);
  assert.equal(res.result.drafted, true);
  assert.equal(res.ended, true);
  assert.equal(res.next, null);
  assert.deepEqual(json(res.events.map((e) => e.type)), ['draft', 'gameEnded']);
  assert.deepEqual(json(res.events[1]), { type: 'gameEnded', route: 'high', drafted: true, draftRank: 1 });
});

test('ルート：高校で指名漏れ、総合50ちょうど → routeDecided（大学）', () => {
  const res = decideSharp('high', 50);
  assert.equal(res.result.drafted, false);
  assert.equal(res.result.rank, null);
  assert.equal(res.result.team, null);
  assert.equal(res.ended, false);
  assert.equal(res.next, 'university');
  assert.deepEqual(json(res.events.map((e) => e.type)), ['draft', 'routeDecided']);
  assert.deepEqual(json(res.events[1]), { type: 'routeDecided', from: 'high', next: 'university', overall: 50, threshold: 50 });
});

test('ルート：高校で指名漏れ、総合50未満 → routeDecided（高卒社会人）', () => {
  const res = decideSharp('high', 49.99);
  assert.equal(res.next, 'workHigh');
  assert.deepEqual(json(res.events[1]), { type: 'routeDecided', from: 'high', next: 'workHigh', overall: 49.99, threshold: 50 });
});

test('ルート：大学で指名 / 指名漏れ（大卒社会人へ、threshold は null）', () => {
  const ok = decideSharp('university', 90);
  assert.deepEqual(json(ok.events[1]), { type: 'gameEnded', route: 'university', drafted: true, draftRank: 1 });
  const ng = decideSharp('university', 55);
  assert.equal(ng.next, 'workUniv');
  assert.deepEqual(json(ng.events[1]), { type: 'routeDecided', from: 'university', next: 'workUniv', overall: 55, threshold: null });
});

test('ルート：社会人で指名漏れなら引退（gameEnded drafted false、draftRank null）', () => {
  for (const kind of ['workHigh', 'workUniv']) {
    const ok = decideSharp(kind, 95);
    assert.deepEqual(json(ok.events[1]), { type: 'gameEnded', route: kind, drafted: true, draftRank: 1 });
    const ng = decideSharp(kind, 40);
    assert.equal(ng.ended, true);
    assert.equal(ng.next, null);
    assert.deepEqual(json(ng.events.map((e) => e.type)), ['draft', 'gameEnded']);
    assert.deepEqual(json(ng.events[1]), { type: 'gameEnded', route: kind, drafted: false, draftRank: null });
  }
});

test('ルート：モードのライン補正が判定に効く（同じ選手が通常は指名漏れ、接待・超接待は指名）', () => {
  // 高校、普通・段0 → 評価 = 能力の値。66 は通常 71 未満、接待 61・超接待 55 以上
  assert.equal(decideSharp('high', 66, 'public', 0, 'normal').result.drafted, false);
  assert.equal(decideSharp('high', 66, 'public', 0, 'easy').result.drafted, true);
  assert.equal(decideSharp('high', 66, 'public', 0, 'veryEasy').result.drafted, true);
});

// ---------------------------------------------------------------------------
// DraftResult と draft イベントの形
// ---------------------------------------------------------------------------

test('DraftResult：kind・age・scout・line・chance・drafted・rank・team。draft イベントは全項目を持つ', () => {
  const player = makePlayer(batterStats([70, 85, 60, 55, 65, 50]), ['talent:power']);
  const record = deepFreeze(makeRecord('high', 'elite', 3));
  for (let seed = 1; seed <= 30; seed++) {
    const res = D.decide({ kind: 'high', mode: 'normal', player, record }, R.create(seed), C);
    const r = res.result;
    assert.deepEqual(json(Object.keys(r)), ['kind', 'age', 'scout', 'line', 'chance', 'drafted', 'rank', 'team']);
    assert.equal(r.kind, 'high');
    assert.equal(r.age, 18);
    assert.equal(r.line, C.draft.lines.high);
    assert.ok(Math.abs(r.chance - D.chance(r.scout.total, 'high', 'normal', C)) < EPS);
    assert.deepEqual(json(res.events[0]), json(Object.assign({ type: 'draft' }, r)));
    // 記録に入る（入力の記録は変えない）
    assert.deepEqual(json(res.record.draft), json(r));
    assert.equal(record.draft, null);
    assert.equal(res.record.bestTier, 3);
    if (r.drafted) {
      assert.ok(Number.isInteger(r.team.index) && r.team.index >= 0 && r.team.index < 12);
      assert.equal(r.team.name, C.draft.teams[r.team.index]);
    } else {
      assert.equal(r.team, null);
      assert.equal(r.rank, null);
    }
    // イベントと記録は結果の写し（同じオブジェクトを共有しない）
    assert.notEqual(res.events[0].scout, res.record.draft.scout);
  }
});

// ---------------------------------------------------------------------------
// 球団（D-003）
// ---------------------------------------------------------------------------

test('球団：架空の12球団で、名前は重ならない', () => {
  const teams = C.draft.teams;
  assert.equal(teams.length, 12);
  assert.equal(new Set(teams).size, 12);
  for (const t of teams) assert.ok(typeof t === 'string' && t.length > 0 && !/https?:/.test(t));
});

test('球団：指名されたら12球団のどれか（ほぼ等確率で全球団が出る）', () => {
  const n = 24000;
  const counts = new Array(12).fill(0);
  let rng = R.create(5);
  for (let i = 0; i < n; i++) {
    const t = D.rollTeam(rng, C);
    rng = t.rng;
    assert.equal(t.team.name, C.draft.teams[t.team.index]);
    counts[t.team.index]++;
  }
  counts.forEach((c, i) => assertRate(c, n, 1 / 12, '球団' + i));
  // decide でも全球団が出る
  const seen = new Set();
  for (let seed = 1; seed <= 400; seed++) {
    const r2 = D.decide({ kind: 'high', mode: 'normal', player: makePlayer(flatStats('batter', 90), []), record: makeRecord('high', 'public', 0) }, R.create(seed), SHARP);
    seen.add(r2.result.team.index);
  }
  assert.equal(seen.size, 12);
});

// ---------------------------------------------------------------------------
// 伸びしろ補正とルートの表示名
// ---------------------------------------------------------------------------

test('伸びしろ補正：通常は高卒+8、大卒・高卒社会人+3、大卒社会人0、指名漏れ−5', () => {
  assert.equal(D.potentialAdjust('high', true, 'normal', C), 8);
  assert.equal(D.potentialAdjust('university', true, 'normal', C), 3);
  assert.equal(D.potentialAdjust('workHigh', true, 'normal', C), 3);
  assert.equal(D.potentialAdjust('workUniv', true, 'normal', C), 0);
  for (const k of KINDS) assert.equal(D.potentialAdjust(k, false, 'normal', C), -5, k);
});

test('伸びしろ補正：接待・超接待は指名でも指名漏れでも 0（D-024）', () => {
  for (const m of ['easy', 'veryEasy']) {
    for (const k of KINDS) {
      assert.equal(D.potentialAdjust(k, true, m, C), 0, m + ' ' + k);
      assert.equal(D.potentialAdjust(k, false, m, C), 0, m + ' ' + k);
    }
  }
  assert.throws(() => D.potentialAdjust('high', true, 'hard', C), /モード/);
  assert.throws(() => D.potentialAdjust('pro', true, 'normal', C), /ドラフトの種類/);
});

test('ルートの表示名：config の draft.routeLabels（指名漏れは引退）', () => {
  assert.deepEqual(json(C.draft.routeLabels), { high: '高卒', university: '大卒', workHigh: '高卒社会人', workUniv: '大卒社会人', undrafted: '引退' });
  assert.equal(D.routeLabel('high', true, C), '高卒');
  assert.equal(D.routeLabel('university', true, C), '大卒');
  assert.equal(D.routeLabel('workHigh', true, C), '高卒社会人');
  assert.equal(D.routeLabel('workUniv', true, C), '大卒社会人');
  for (const k of KINDS) assert.equal(D.routeLabel(k, false, C), '引退');
  assert.throws(() => D.routeLabel('pro', true, C), /ルート/);
});

// ---------------------------------------------------------------------------
// 再現性と乱数の引き方
// ---------------------------------------------------------------------------

test('再現性：同じシードと同じ入力なら同じ結果。入力と乱数の状態は書き換えない', () => {
  const player = deepFreeze(makePlayer(batterStats([72, 80, 61, 66, 70, 58]), ['scoutFavorite']));
  const record = deepFreeze(makeRecord('high', 'rising', 2));
  for (let seed = 1; seed <= 50; seed++) {
    const rng = deepFreeze(R.create(seed));
    const a = D.decide({ kind: 'high', mode: 'normal', player, record }, rng, C);
    const b = D.decide({ kind: 'high', mode: 'normal', player, record }, rng, C);
    assert.deepEqual(json(a), json(b));
  }
});

test('乱数の引き方：指名の判定に1つ（float）、指名されたら球団に1つ（int）', () => {
  const player = makePlayer(flatStats('batter', 70), []);
  const record = makeRecord('high', 'public', 1);
  let drafted = 0;
  let undrafted = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const rng = R.create(seed);
    const res = D.decide({ kind: 'high', mode: 'normal', player, record }, rng, C);
    const r = R.stream(rng);
    const x = r.float();
    assert.equal(res.result.drafted, x < res.result.chance);
    if (res.result.drafted) {
      drafted++;
      assert.equal(res.result.team.index, r.int(0, C.draft.teams.length - 1));
    } else {
      undrafted++;
    }
    assert.deepEqual(json(res.rng), json(r.state()));
  }
  assert.ok(drafted > 0 && undrafted > 0);
});

// ---------------------------------------------------------------------------
// T-108（QA から持ち越し）：高校で指名漏れの行き先はスカウト評価ではなく総合で決まる（D-030）
// ---------------------------------------------------------------------------

test('進路：スカウト評価は50以上でも総合が50未満なら高卒社会人（行き先は総合で決まる。D-030）', () => {
  // 上位2つが高く、ほかが低い選手：総合 48.67、スカウト評価 69.33 + 大会の実績
  const stats = batterStats([90, 90, 28, 28, 28, 28]);
  const player = makePlayer(stats, []);
  const record = makeRecord('high', 'public', 1);
  const res = D.decide({ kind: 'high', mode: 'normal', player, record }, R.create(7), SHARP);
  assert.equal(res.result.drafted, false, 'ライン71に届かないので指名漏れ');
  assert.ok(res.result.scout.total >= C.draft.universityThreshold, 'スカウト評価は50以上: ' + res.result.scout.total);
  assert.ok(D.overall(stats) < C.draft.universityThreshold, '総合は50未満');
  assert.equal(res.next, 'workHigh');
  const ev = json(res.events[1]);
  assert.equal(ev.type, 'routeDecided');
  assert.equal(ev.next, 'workHigh');
  assert.ok(Math.abs(ev.overall - D.overall(stats)) < EPS, 'routeDecided の overall は総合（スカウト評価ではない）');
  assert.equal(ev.threshold, C.draft.universityThreshold);
});

test('進路：総合が50以上ならスカウト評価が50未満でも大学（行き先は総合で決まる。D-030）', () => {
  // 総合 51 の平らな選手に、大会に出ていない −3 とマイナス能力4つの −4 → スカウト評価 44
  const stats = flatStats('batter', 51);
  const player = makePlayer(stats, ['injuryProne', 'chokes', 'streaky', 'plateau']);
  const record = makeRecord('high', 'public', -1);
  const res = D.decide({ kind: 'high', mode: 'normal', player, record }, R.create(8), SHARP);
  assert.equal(res.result.drafted, false);
  assert.ok(res.result.scout.total < C.draft.universityThreshold, 'スカウト評価は50未満: ' + res.result.scout.total);
  assert.ok(D.overall(stats) >= C.draft.universityThreshold, '総合は50以上');
  assert.equal(res.next, 'university');
  assert.deepEqual(json(res.events[1]), { type: 'routeDecided', from: 'high', next: 'university', overall: 51, threshold: 50 });
});
