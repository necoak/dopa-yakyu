'use strict';
// T-104：大会（src/engine/tournament.js）
// 企画書：大会（結果とボーナス、学校ごとの勝ち上がりやすさ）、チームメイト（大会への効果）、
//         特殊能力（大舞台の申し子、本番に弱い）、能力値システム（スカウト評価の大会の実績）
// 決定：D-015（チームメイトの補正）、D-016（出なかった段階の −3）、D-017（大会の伸びに成長ボーナスをかけない、
//       80以上の半減はかける）、D-021（新設の公式戦）、D-023（申し子1.3倍、本番に弱い25%）
// docs/api.md 4節 StageRecord・YearRecord、8節 tournament・tournamentSkipped・stageEnded、16節 tournament.names
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, json } = require('./helpers/stats.js');
const { withM14Values } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const REF = Dopa.createConfig(Dopa.configPatches.reference);
const M14C = withM14Values(C);
const R = Dopa.core.rng;
const T = Dopa.core.tournament;
const SC = Dopa.core.school;
// T-1515：企画書の文との照合に使う
const DESIGN = fs.readFileSync(path.resolve(__dirname, '..', '..', 'docs', 'game-design.md'), 'utf8');

const EPS = 1e-12;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const SCHOOL_TYPES = ['public', 'elite', 'rising', 'poor', 'kids'];
const B3 = C.teammates.bonusByRank.B * 3; // B評価3人 = +9%
// +15%（M15 までの上限。M16 の Q2 で bonusCap は null〔上限なし〕になったので数で書く。T-1601）
const CAP = 0.15;
const M15CAP = Dopa.createConfig({ teammates: { bonusCap: CAP } });

function makePlayer(kind, value, abilities) {
  const stats = {};
  for (const s of C.player.stats[kind]) stats[s] = value;
  return { id: 'ptest', name: 'テスト', kind, stats, abilities: (abilities || []).map((id) => ({ id })) };
}

function baseInput(over) {
  return Object.assign(
    { player: makePlayer('batter', 40), mode: 'normal', stage: 'high', year: 1, schoolType: 'public', teammateBonus: 0, bestTier: -1 },
    over || {}
  );
}

// n 回大会を戦い、段ごとの回数を数える（最終の段 tier と、下がる前の naturalTier）
function countTiers(input, n, seed, config) {
  const tier = [0, 0, 0, 0, 0];
  const natural = [0, 0, 0, 0, 0];
  let choked = 0;
  let rng = R.create(seed);
  for (let i = 0; i < n; i++) {
    const res = T.play(input, rng, config);
    rng = res.rng;
    tier[res.event.tier]++;
    natural[res.event.naturalTier]++;
    if (res.event.choked) choked++;
  }
  return { tier, natural, choked };
}

// ---------------------------------------------------------------------------
// 結果の確率
// ---------------------------------------------------------------------------

test('確率：補正なしは学校の種類の表そのまま（小学は普通と同じ）', () => {
  for (const type of SCHOOL_TYPES) {
    const d = T.distFor({ schoolType: type, teammateBonus: 0, abilities: [] });
    assert.deepEqual(json(d), json(C.tournament.dist[type]), type);
  }
  assert.deepEqual(json(C.tournament.dist.kids), json(C.tournament.dist.public), '小学は普通と同じ');
  // 企画書の表（強豪は T-1503〔M15 の調整、D-173 (4)〕で [0.30, 0.30, 0.25, 0.10, 0.05] から変えた。企画書の表は PO が直す）
  assert.deepEqual(json(C.tournament.dist.elite), [0.28, 0.32, 0.29, 0.08, 0.03]);
  assert.deepEqual(json(C.tournament.dist.public), [0.55, 0.3, 0.12, 0.025, 0.005]);
  assert.deepEqual(json(C.tournament.dist.rising), [0.45, 0.32, 0.16, 0.05, 0.02]); // T-501 で調整（D-045）
  assert.deepEqual(json(C.tournament.dist.poor), [0.65, 0.25, 0.08, 0.015, 0.005]);
});

test('確率：チームメイト +9%（B評価3人）で地方ベスト8以上の各結果が約1.4倍、増えた分は敗退から引く（D-015）', () => {
  const m = 1 + C.teammates.tournament.perBonus * B3;
  assert.ok(Math.abs(m - 1.4) < 0.05, '約1.4倍: ' + m);
  for (const type of SCHOOL_TYPES) {
    const base = C.tournament.dist[type];
    const d = T.distFor({ schoolType: type, teammateBonus: B3, abilities: [] });
    assert.ok(Math.abs(sum(d) - 1) < EPS, type + ' の合計');
    for (let i = 1; i < 5; i++) assert.ok(Math.abs(d[i] - base[i] * m) < EPS, type + ' 段' + i);
    const added = sum(base.slice(1)) * (m - 1);
    assert.ok(Math.abs(d[0] - (base[0] - added)) < EPS, type + ' 敗退');
  }
});

test('確率：チームメイト +15% で約1.6倍（普通・新設・貧乏）', () => {
  const m = 1 + C.teammates.tournament.perBonus * CAP;
  assert.ok(Math.abs(m - 1.6) < EPS);
  for (const type of ['public', 'rising', 'poor', 'kids']) {
    const base = C.tournament.dist[type];
    const d = T.distFor({ schoolType: type, teammateBonus: CAP, abilities: [] });
    for (let i = 1; i < 5; i++) assert.ok(Math.abs(d[i] / base[i] - 1.6) < 1e-9, type + ' 段' + i);
    assert.ok(d[0] > 0);
  }
  // 上限（M15 の値 0.15 の config）を超える値を渡しても上限で止まる
  assert.deepEqual(T.distFor({ schoolType: 'public', teammateBonus: 0.5, abilities: [] }, M15CAP), T.distFor({ schoolType: 'public', teammateBonus: CAP, abilities: [] }, M15CAP));
  // M16（T-1601、Q2・D-188 (1)）：上限なし（既定）では切らない
  assert.notDeepEqual(T.distFor({ schoolType: 'public', teammateBonus: 0.5, abilities: [] }), T.distFor({ schoolType: 'public', teammateBonus: CAP, abilities: [] }));
});

test('確率：強豪で上位の合計が1を超えたら、上位だけで割り戻して敗退は0（D-015）', () => {
  const base = C.tournament.dist.elite;
  const upper = sum(base.slice(1)); // 0.72（T-1503。前は 0.70）
  // +15%：0.72 × 1.6 = 1.152 > 1
  const d = T.distFor({ schoolType: 'elite', teammateBonus: CAP, abilities: [] });
  assert.equal(d[0], 0);
  assert.ok(Math.abs(sum(d) - 1) < EPS);
  for (let i = 1; i < 5; i++) assert.ok(Math.abs(d[i] - base[i] / upper) < EPS, '上位の比は表のまま: 段' + i);
  // +9%：0.72 × 1.36 = 0.9792 ≤ 1 なので敗退が 0.0208 残る（T-1503。前は 0.70 × 1.36 = 0.952 で 0.048）
  assert.ok(upper * 1.36 < 1, '+9% では敗退が残る（D-015）');
  const d9 = T.distFor({ schoolType: 'elite', teammateBonus: B3, abilities: [] });
  assert.ok(Math.abs(d9[0] - (1 - upper * 1.36)) < EPS);
  // ちょうど1になる境目（上位の合計 × m = 1）でも敗退は0で、合計1
  const edge = T.scaleDist(base, 1 / upper, 'absorbLoss');
  assert.ok(Math.abs(edge[0]) < 1e-12 && Math.abs(sum(edge) - 1) < EPS);
});

test('確率：参照モードは全体を合計で割り戻す（balance_sim.py の roll_tier）', () => {
  for (const type of SCHOOL_TYPES) {
    for (const b of [0, B3, CAP]) {
      const base = REF.tournament.dist[type]; // 参照モードの表（新設は T-501 の調整前の値。D-045）
      const raw = [base[0]].concat(base.slice(1).map((p) => p * (1 + 4 * b)));
      const s = sum(raw);
      const d = T.distFor({ schoolType: type, teammateBonus: b, abilities: [] }, REF);
      raw.forEach((p, i) => assert.ok(Math.abs(d[i] - p / s) < EPS, type + ' b=' + b + ' 段' + i));
    }
  }
});

test('確率：大舞台の申し子は地方ベスト8以上の各結果が1.3倍（D-023）。チームメイトと掛け合わせる', () => {
  const mBig = C.abilities.rare.bigStage.tournamentUpperMult;
  assert.equal(mBig, 1.3);
  const base = C.tournament.dist.public;
  const d = T.distFor({ schoolType: 'public', teammateBonus: 0, abilities: ['bigStage'] });
  for (let i = 1; i < 5; i++) assert.ok(Math.abs(d[i] - base[i] * 1.3) < EPS);
  // AbilityEntry の配列でもよい
  assert.deepEqual(T.distFor({ schoolType: 'public', abilities: [{ id: 'bigStage' }] }), d);
  // チームメイトと合わせた倍率は積。順にかけても、まとめてかけても同じ（どちらの割り戻し方でも）
  const um = T.upperMult({ teammateBonus: B3, abilities: ['bigStage'] });
  assert.ok(Math.abs(um.mult - 1.36 * 1.3) < EPS);
  for (const type of SCHOOL_TYPES) {
    for (const norm of ['absorbLoss', 'renormalize']) {
      const b = C.tournament.dist[type];
      const once = T.scaleDist(b, um.teammates * um.bigStage, norm);
      const seq = T.scaleDist(T.scaleDist(b, um.teammates, norm), um.bigStage, norm);
      once.forEach((p, i) => assert.ok(Math.abs(p - seq[i]) < 1e-12, type + ' ' + norm + ' 段' + i));
    }
  }
  // 強豪 +9% と申し子：0.952 × 1.3 > 1 で敗退0
  assert.equal(T.distFor({ schoolType: 'elite', teammateBonus: B3, abilities: ['bigStage'] })[0], 0);
});

test('確率：実際の抽選の割合が確率の表に合う（普通 +9%、強豪 +15%）', () => {
  for (const [type, b, seed] of [['public', B3, 11], ['elite', CAP, 12]]) {
    const n = 40000;
    const d = T.distFor({ schoolType: type, teammateBonus: b, abilities: [] });
    const c = countTiers(baseInput({ schoolType: type, teammateBonus: b }), n, seed);
    for (let i = 0; i < 5; i++) {
      if (d[i] === 0) assert.equal(c.tier[i], 0, type + ' 段' + i + ' は出ない');
      else assertRate(c.tier[i], n, d[i], type + ' 段' + i);
    }
  }
});

test('強豪で1年からレギュラー、チームメイトなしで3年連続全国優勝は全国優勝の確率の3乗（T-1503：3% の3乗 = 0.0027%）', () => {
  const p = T.distFor({ schoolType: 'elite', teammateBonus: 0, abilities: [] })[4];
  assert.equal(p, C.tournament.dist.elite[4]);
  const three = p ** 3;
  assert.ok(Math.abs(three - 2.7e-5) < 1e-12, '0.03 の3乗: ' + three);
  // その場合の伸び：全能力 +21
  assert.equal(C.tournament.tiers[4].growth * 3, 21);
});

// 企画書の文（「勝ち上がり」の表の下）。T-1503 で全国優勝を 5% → 3% にし、PO が企画書の文を「約0.01%（1万人に1人）」から
// 「約0.003%（約4万人に1人）」に直した（310c4d2）ので todo を外して照合する（T-1515、D-175 (2)）。文の数値は config の確率から組み立てる
test('企画書：強豪で1年からレギュラー、チームメイトなしで3年連続全国優勝は約0.003%（約4万人に1人）', () => {
  const p = T.distFor({ schoolType: 'elite', teammateBonus: 0, abilities: [] })[4];
  const three = p ** 3;
  const phrase = '3年連続で全国優勝する確率はチームメイトなしで約' + (three * 100).toFixed(3) + '%（約' + Math.round(1 / three / 1e4) + '万人に1人）';
  assert.ok(DESIGN.includes(phrase), '企画書に「' + phrase + '」が見つからない');
  assert.equal(phrase, '3年連続で全国優勝する確率はチームメイトなしで約0.003%（約4万人に1人）');
  // 企画書の表の強豪の行（全国優勝 3%）と config の確率も同じ
  assert.ok(DESIGN.includes('| 強豪 | 28% | 32% | 29% | 8% | 3% |'), '企画書の強豪の行');
  assert.deepEqual(Array.from(C.tournament.dist.elite), [0.28, 0.32, 0.29, 0.08, 0.03]);
});

// ---------------------------------------------------------------------------
// 出場できる年
// ---------------------------------------------------------------------------

test('出場：新設は3年目から（D-021：3年に満たない大卒社会人は最終年から）、それより前に play を呼ぶとエラー', () => {
  for (const [stage, from] of [['junior', 3], ['high', 3], ['university', 3], ['workHigh', 3], ['workUniv', 2]]) {
    for (let y = 1; y <= C.timeline.stages[stage].spins; y++) {
      const input = baseInput({ schoolType: 'rising', stage, year: y });
      const e = T.entry({ schoolType: 'rising', stage, year: y, regular: true });
      if (y < from) {
        assert.throws(() => T.play(input, R.create(1)), /大会に出られません/, stage + ' ' + y);
        assert.deepEqual(json(e), { held: true, ok: false, event: { type: 'tournamentSkipped', reason: 'notYet' } });
      } else {
        assert.equal(T.play(input, R.create(1)).event.year, y);
        assert.deepEqual(json(e), { held: true, ok: true, event: null });
      }
    }
  }
});

test('出場：控えは notRegular、小学は小1〜小5はレギュラーだけ・小6はベンチ入りも（M15 の Y2）、大会のない年は event なし', () => {
  assert.deepEqual(json(T.entry({ schoolType: 'elite', stage: 'high', year: 2, regular: false })), {
    held: true,
    ok: false,
    event: { type: 'tournamentSkipped', reason: 'notRegular' },
  });
  // M15（Y2、D-168 (1)）：小1〜小5はレギュラーなら大会、ベンチ入り・ベンチ外は大会のない年と同じ（event なし）
  for (let y = 1; y <= 5; y++) {
    assert.deepEqual(json(T.entry({ schoolType: 'kids', stage: 'elementary', year: y, regular: true })), { held: true, ok: true, event: null });
    assert.equal(T.play(baseInput({ schoolType: 'kids', stage: 'elementary', year: y }), R.create(1)).event.stage, 'elementary');
    for (const role of ['bench', 'out']) {
      assert.deepEqual(json(T.entry({ schoolType: 'kids', stage: 'elementary', year: y, role })), { held: false, ok: false, event: null });
    }
    assert.throws(() => T.play(baseInput({ schoolType: 'kids', stage: 'elementary', year: y, role: 'bench' }), R.create(1)));
    // M14 の値：小1〜小5は大会なし
    assert.deepEqual(json(T.entry({ schoolType: 'kids', stage: 'elementary', year: y, regular: true }, M14C)), { held: false, ok: false, event: null });
    assert.throws(() => T.play(baseInput({ schoolType: 'kids', stage: 'elementary', year: y }), R.create(1), M14C));
  }
  assert.equal(T.entry({ schoolType: 'kids', stage: 'elementary', year: 6, regular: true }).ok, true);
  assert.equal(T.entry({ schoolType: 'kids', stage: 'elementary', year: 6, role: 'bench' }).ok, true);
  assert.deepEqual(json(T.entry({ schoolType: 'kids', stage: 'elementary', year: 6, role: 'out' }).event), { type: 'tournamentSkipped', reason: 'notRegular' });
  assert.equal(T.play(baseInput({ schoolType: 'kids', stage: 'elementary', year: 6 }), R.create(1)).event.stage, 'elementary');
  assert.equal(T.play(baseInput({ schoolType: 'kids', stage: 'elementary', year: 6, role: 'bench' }), R.create(1)).event.role, 'bench');
});

// ---------------------------------------------------------------------------
// 能力ボーナス
// ---------------------------------------------------------------------------

// 指定の段が出るまで乱数を進めて1回分を返す
function playUntil(input, wantTier, seed, config) {
  let rng = R.create(seed);
  for (let i = 0; i < 100000; i++) {
    const res = T.play(input, rng, config);
    if (res.event.tier === wantTier) return res;
    rng = res.rng;
  }
  throw new Error('段 ' + wantTier + ' が出ませんでした');
}

test('能力ボーナス：段ごとに全能力 +0/+1/+2/+4/+7（通常モード、80未満）', () => {
  const expected = [0, 1, 2, 4, 7];
  for (const kind of ['batter', 'pitcher']) {
    for (let tier = 0; tier < 5; tier++) {
      const input = baseInput({ player: makePlayer(kind, 40), schoolType: 'elite' });
      const res = playUntil(input, tier, 100 + tier);
      assert.equal(res.event.growth, expected[tier]);
      assert.deepEqual(Object.keys(res.event.gains), json(C.player.stats[kind]));
      for (const s of C.player.stats[kind]) {
        assert.equal(res.event.gains[s], expected[tier], kind + ' ' + s);
        assert.equal(res.player.stats[s], 40 + expected[tier]);
      }
    }
  }
});

// 成長の補正は T-1405（M14 の X4、D-152）で接待 0.8 → 0.87、超接待 0.65 → 0.70、T-1503（M15 の調整）で 0.85・0.65、
// T-1603（M16 の調整）で 0.86・0.66
test('能力ボーナス：モードの成長の補正をかける（接待0.86倍、超接待0.66倍）', () => {
  for (const mode of ['normal', 'easy', 'veryEasy']) {
    const res = playUntil(baseInput({ mode, schoolType: 'elite' }), 4, 7);
    const g = 7 * C.modes[mode].growthMult;
    assert.ok(Math.abs(res.event.growth - g) < EPS, mode);
    assert.ok(Math.abs(res.player.stats.contact - (40 + g)) < EPS, mode);
  }
  const g = T.growthFor(3, 'public', 'easy');
  assert.ok(Math.abs(g.growth - 4 * 0.86) < EPS);
  assert.equal(g.upset, false);
});

test('能力ボーナス：チームメイトの成長ボーナスはかけない（D-017）', () => {
  for (const b of [0, B3, CAP]) {
    const res = playUntil(baseInput({ schoolType: 'elite', teammateBonus: b }), 2, 21);
    assert.equal(res.event.growth, 2, 'b=' + b);
    for (const s of C.player.stats.batter) assert.equal(res.event.gains[s], 2);
  }
});

test('能力ボーナス：80以上は半分（80ちょうども、D-017・D-018）、伸びしろ無限は半分にしない、モードの上限で切る', () => {
  const p = makePlayer('batter', 40);
  p.stats = Object.assign({}, p.stats, { contact: 79.9, power: 80, speed: 99, arm: 83 });
  const res = playUntil(baseInput({ player: p, schoolType: 'elite' }), 4, 31);
  assert.ok(Math.abs(res.event.gains.contact - 7) < EPS, '79.9 は半分にしない');
  assert.ok(Math.abs(res.event.gains.power - 3.5) < EPS, '80 は半分');
  assert.ok(Math.abs(res.player.stats.speed - 100) < EPS, '上限100で切る');
  assert.ok(Math.abs(res.event.gains.speed - 1) < EPS);
  assert.ok(Math.abs(res.event.gains.arm - 3.5) < EPS);

  const lim = makePlayer('batter', 80, ['limitless']);
  const r2 = playUntil(baseInput({ player: lim, schoolType: 'elite' }), 4, 32);
  assert.equal(r2.event.gains.contact, 7, '伸びしろ無限');

  // 接待（T-1405、M14 の X4：上限は100。85 では止まらない。7 × 0.86 × 0.5 = 3.01。成長の補正は T-1503 で 0.85、T-1603 で 0.86）
  const e = makePlayer('pitcher', 83);
  const r3 = playUntil(baseInput({ player: e, mode: 'easy', schoolType: 'elite' }), 4, 33);
  for (const s of C.player.stats.pitcher) {
    assert.ok(Math.abs(r3.player.stats[s] - 86.01) < EPS, s);
    assert.ok(Math.abs(r3.event.gains[s] - 3.01) < EPS, s);
  }
  const e98 = makePlayer('pitcher', 98);
  const r4 = playUntil(baseInput({ player: e98, mode: 'easy', schoolType: 'elite' }), 4, 33);
  for (const s of C.player.stats.pitcher) {
    assert.ok(Math.abs(r4.player.stats[s] - 100) < EPS, s);
    assert.ok(Math.abs(r4.event.gains[s] - 2) < EPS, s);
  }
  // モードの statCap で切る仕組み：上限を85にした config では85で止まる
  const X = Dopa.createConfig({ modes: { easy: { statCap: 85 } } });
  const r5 = playUntil(baseInput({ player: e, mode: 'easy', schoolType: 'elite' }), 4, 33, X);
  for (const s of C.player.stats.pitcher) {
    assert.ok(Math.abs(r5.player.stats[s] - 85) < EPS, s);
    assert.ok(Math.abs(r5.event.gains[s] - 2) < EPS, s);
  }
});

test('下剋上：貧乏校は勝ったら伸びが2倍、全国優勝は+14。地方で敗退は false', () => {
  for (let tier = 0; tier < 5; tier++) {
    const res = playUntil(baseInput({ schoolType: 'poor', teammateBonus: CAP }), tier, 41 + tier);
    const expectUpset = tier > 0;
    assert.equal(res.event.upset, expectUpset, '段' + tier);
    assert.equal(res.event.growth, C.tournament.tiers[tier].growth * (expectUpset ? 2 : 1));
  }
  assert.equal(T.growthFor(4, 'poor', 'normal').growth, 14);
  assert.ok(Math.abs(T.growthFor(4, 'poor', 'veryEasy').growth - 14 * 0.66) < EPS); // 超接待の成長の補正は T-1503 で 0.65、T-1603 で 0.66
  for (const type of ['public', 'elite', 'rising', 'kids']) assert.equal(T.growthFor(4, type, 'normal').upset, false, type);
});

// ---------------------------------------------------------------------------
// 本番に弱い
// ---------------------------------------------------------------------------

test('本番に弱い：地方で敗退以外のとき25%で1段下げる。naturalTier は下がる前の段', () => {
  const n = 60000;
  const input = baseInput({ player: makePlayer('batter', 40, ['chokes']), schoolType: 'elite' });
  const c = countTiers(input, n, 51);
  const d = C.tournament.dist.elite;
  const p = C.abilities.minus.chokes.dropProb;
  assert.equal(p, 0.25);
  const upper = n - c.natural[0];
  assertRate(c.choked, upper, p, '下がった割合（段0より上のとき）');
  // 最終の段の分布：P(k) = (1−p)·d[k] + p·d[k+1]（段0は d[0] + p·d[1]）
  for (let k = 0; k < 5; k++) {
    const expected = (k === 0 ? d[0] : (1 - p) * d[k]) + (k < 4 ? p * d[k + 1] : 0);
    assertRate(c.tier[k], n, expected, '最終の段' + k);
  }
});

test('本番に弱い：段0のときと持っていないときは乱数を引かない（段の抽選の1つだけ）、段0より上なら1つ多く引く', () => {
  let zeroSeen = 0;
  let upperSeen = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const base = R.create(seed);
    const oneDraw = R.stream(base);
    oneDraw.float();
    const afterOne = json(oneDraw.state());
    oneDraw.float();
    const afterTwo = json(oneDraw.state());
    const r0 = T.play(baseInput({ player: makePlayer('batter', 40, ['chokes']) }), base);
    if (r0.event.naturalTier === 0) {
      // 段0：本番に弱いがあっても引かない
      zeroSeen++;
      assert.equal(r0.event.choked, false);
      assert.deepEqual(json(r0.rng), afterOne);
    } else {
      // 段0より上：本番に弱いの抽選で1つ多く引く
      upperSeen++;
      assert.deepEqual(json(r0.rng), afterTwo);
    }
    // 持っていない
    const r1 = T.play(baseInput(), base);
    assert.deepEqual(json(r1.rng), afterOne);
    assert.equal(r1.event.choked, false);
    assert.equal(r1.event.naturalTier, r1.event.tier);
  }
  assert.ok(zeroSeen > 0 && upperSeen > 0);
});

test('本番に弱い・大舞台の申し子：申し子は抽選前の確率、本番に弱いは抽選後の段に当てる（両方持つとき）', () => {
  const n = 60000;
  const input = baseInput({ player: makePlayer('batter', 40, ['bigStage', 'chokes']), schoolType: 'public' });
  const c = countTiers(input, n, 71);
  const d = T.distFor({ schoolType: 'public', abilities: ['bigStage'] });
  for (let k = 0; k < 5; k++) assertRate(c.natural[k], n, d[k], 'naturalTier ' + k);
  const p = 0.25;
  for (let k = 0; k < 5; k++) {
    const expected = (k === 0 ? d[0] : (1 - p) * d[k]) + (k < 4 ? p * d[k + 1] : 0);
    assertRate(c.tier[k], n, expected, 'tier ' + k);
  }
});

test('本番に弱い：貧乏校で地方ベスト8から段0に下がったら下剋上は false、伸びは0', () => {
  const input = baseInput({ player: makePlayer('batter', 40, ['chokes']), schoolType: 'poor' });
  let rng = R.create(81);
  let found = null;
  for (let i = 0; i < 100000 && !found; i++) {
    const res = T.play(input, rng);
    rng = res.rng;
    if (res.event.choked && res.event.naturalTier === 1) found = res;
  }
  assert.ok(found);
  assert.equal(found.event.tier, 0);
  assert.equal(found.event.upset, false);
  assert.equal(found.event.growth, 0);
  assert.equal(found.event.bestTier, 0);
});

// ---------------------------------------------------------------------------
// 最高成績とスカウト
// ---------------------------------------------------------------------------

test('bestTier：その段階のこれまでの最高成績と、この大会（下がったあとの段）の大きいほう', () => {
  let best = -1;
  let rng = R.create(91);
  const input = baseInput({ player: makePlayer('batter', 40, ['chokes']), schoolType: 'elite' });
  for (let i = 0; i < 300; i++) {
    const res = T.play(Object.assign({}, input, { bestTier: best }), rng);
    rng = res.rng;
    const expected = Math.max(best, res.event.tier);
    assert.equal(res.bestTier, expected);
    assert.equal(res.event.bestTier, expected);
    best = res.bestTier;
  }
  assert.equal(best, 4);
  // 省略時は -1 から
  const r = T.play(baseInput({ bestTier: undefined }), R.create(1));
  assert.equal(r.bestTier, r.event.tier);
});

test('recordResult：StageRecord の bestTier とその年の YearRecord.tier を入れる（元の記録は変えない）', () => {
  const { record } = SC.startStage('high', { type: 'elite', stage: 'high', name: 'x', label: 'y' });
  const withYear = Object.assign({}, record, { years: [{ year: 1, tier: null }, { year: 2, tier: null }] });
  const before = json(withYear);
  const a = T.recordResult(withYear, 2);
  assert.deepEqual(json(withYear), before);
  assert.equal(a.bestTier, 2);
  assert.deepEqual(json(a.years.map((y) => y.tier)), [null, 2]);
  const b = T.recordResult(a, 1);
  assert.equal(b.bestTier, 2, '下がらない');
  assert.deepEqual(json(b.years.map((y) => y.tier)), [null, 1]);
});

test('大会の実績：最高成績の段のスカウト点 +0/+1/+2/+3/+5、貧乏校は2倍（下剋上）', () => {
  const scout = [0, 1, 2, 3, 5];
  for (let k = 0; k < 5; k++) {
    for (const type of ['public', 'elite', 'rising', 'kids']) assert.equal(T.stageScout({ bestTier: k, schoolType: type }), scout[k], type + k);
    assert.equal(T.stageScout({ bestTier: k, schoolType: 'poor' }), scout[k] * 2, 'poor ' + k);
  }
});

test('大会の実績：一度も出られなかった段階は −3。学校のスカウト補正は別に足す（参照モードは足さない、D-016）', () => {
  for (const type of ['public', 'elite', 'rising', 'poor']) {
    assert.equal(T.stageScout({ bestTier: -1, schoolType: type }), -3);
    assert.equal(T.stageScout({ bestTier: -1, schoolType: type }, REF), -3);
    assert.equal(T.schoolScout({ bestTier: -1, schoolType: type }), C.schools.types[type].scout, type);
    assert.equal(T.schoolScout({ bestTier: 0, schoolType: type }), C.schools.types[type].scout, type);
    assert.equal(T.schoolScout({ bestTier: -1, schoolType: type }, REF), 0, '参照モード ' + type);
    assert.equal(T.schoolScout({ bestTier: 2, schoolType: type }, REF), C.schools.types[type].scout, '参照モード ' + type);
  }
  // 参照シミュレーションの戻り値（best < 0 なら -3、そうでなければ TIER_SCOUT × tbm + scout）と一致
  for (const type of ['public', 'elite', 'rising', 'poor']) {
    for (let best = -1; best < 5; best++) {
      const tbm = type === 'poor' ? 2 : 1;
      const refValue = best < 0 ? -3 : [0, 1, 2, 3, 5][best] * tbm + C.schools.types[type].scout;
      const got = T.stageScout({ bestTier: best, schoolType: type }, REF) + T.schoolScout({ bestTier: best, schoolType: type }, REF);
      assert.equal(got, refValue, type + ' ' + best);
    }
  }
});

test('endStage：tournamentScout を確定し、stageEnded（stage、bestTier、tournamentScout）を返す', () => {
  const { record } = SC.startStage('high', { type: 'poor', stage: 'high', name: 'x', label: 'y' });
  const a = T.endStage(record);
  assert.equal(record.tournamentScout, null, '元の記録は変えない');
  assert.equal(a.record.tournamentScout, -3);
  assert.deepEqual(json(a.event), { type: 'stageEnded', stage: 'high', bestTier: -1, tournamentScout: -3 });
  const b = T.endStage(T.recordResult(record, 4));
  assert.equal(b.record.tournamentScout, 10);
  assert.deepEqual(json(b.event), { type: 'stageEnded', stage: 'high', bestTier: 4, tournamentScout: 10 });
});

// ---------------------------------------------------------------------------
// 大会名とイベントの形
// ---------------------------------------------------------------------------

test('大会名：すべての段階に架空の地方大会・全国大会の名前がある（実在の名前を使わない）', () => {
  const banned = ['甲子園', '選抜', '選手権', '国体', '神宮', '都市対抗', '春の', '夏の'];
  for (const stage of Object.keys(C.timeline.stages)) {
    const n = T.names(stage);
    for (const name of [n.localName, n.nationalName]) {
      assert.equal(typeof name, 'string');
      assert.ok(name.length > 0, stage);
      for (const b of banned) assert.ok(!name.includes(b), stage + ': ' + name);
    }
    assert.notEqual(n.localName, n.nationalName);
  }
  assert.throws(() => T.names('nope'));
});

test('大会名（M7、D-063・D-065）：段階ごとの format・title と、前半・後半（地方・全国）の名前', () => {
  const want = {
    elementary: ['cup', 'ドパっ子杯', 'ドパっ子杯 地区大会', 'ドパっ子杯 全国大会'],
    junior: ['cup', '翔球旗', '翔球旗 地区大会', '翔球旗 全国大会'],
    high: ['cup', '白陽旗', '白陽旗 地方大会', '白陽旗 全国大会'],
    university: ['league', '星彩大学リーグ', '星彩大学リーグ 春', '星彩大学リーグ 秋'],
    workHigh: ['league', '鋼星リーグ', '鋼星リーグ 前期', '鋼星リーグ 後期'],
    workUniv: ['league', '鋼星リーグ', '鋼星リーグ 前期', '鋼星リーグ 後期'],
  };
  assert.deepEqual(Object.keys(want).sort(), Object.keys(C.timeline.stages).sort());
  for (const [stage, [format, title, localName, nationalName]] of Object.entries(want)) {
    assert.deepEqual(json(T.names(stage)), { format, title, localName, nationalName }, stage);
    // まとめの名前は前半・後半の名前の頭にある
    assert.ok(localName.startsWith(title) && nationalName.startsWith(title), stage);
  }
  // リーグ戦の名前に「全国」「地方」「地区」を出さない（D-063）
  for (const stage of ['university', 'workHigh', 'workUniv']) {
    const n = T.names(stage);
    for (const s of [n.title, n.localName, n.nationalName]) {
      for (const b of ['全国', '地方', '地区', '杯']) assert.ok(!s.includes(b), stage + ': ' + s);
    }
  }
});

test('tournament イベントの format・title（M7）：段階ごとに config.tournament.names と同じ', () => {
  for (const stage of ['elementary', 'junior', 'high', 'university', 'workHigh', 'workUniv']) {
    const year = C.timeline.stages[stage].tournamentYears[0];
    const ev = T.play(baseInput({ stage, year, schoolType: stage === 'elementary' ? 'kids' : 'public' }), R.create(11)).event;
    const n = C.tournament.names[stage];
    assert.equal(ev.format, n.format, stage);
    assert.equal(ev.title, n.title, stage);
    assert.equal(ev.localName, n.local, stage);
    assert.equal(ev.nationalName, n.national, stage);
    assert.equal(ev.format, Dopa.view.tournamentFormat(stage), stage);
  }
});

test('tournament イベントの形（docs/api.md 8節）', () => {
  const res = T.play(baseInput({ stage: 'university', year: 2, schoolType: 'elite' }), R.create(5));
  const ev = json(res.event);
  assert.deepEqual(Object.keys(ev), ['type', 'stage', 'year', 'format', 'title', 'localName', 'nationalName', 'tier', 'tierId', 'naturalTier', 'choked', 'upset', 'role', 'roleMult', 'scout', 'growth', 'gains', 'bestTier']);
  // M9（D-074）：role を省くとレギュラー（倍率1）。scout はその大会のスカウト点
  assert.equal(ev.role, 'regular');
  assert.equal(ev.roleMult, 1);
  assert.equal(ev.scout, C.tournament.tiers[ev.tier].scout);
  assert.equal(ev.type, 'tournament');
  assert.equal(ev.stage, 'university');
  assert.equal(ev.year, 2);
  // M7（D-063・D-065）：大学はリーグ戦。localName・nationalName は春と秋のリーグ
  assert.equal(ev.format, 'league');
  assert.equal(ev.title, '星彩大学リーグ');
  assert.equal(ev.localName, '星彩大学リーグ 春');
  assert.equal(ev.nationalName, '星彩大学リーグ 秋');
  assert.equal(ev.localName, C.tournament.names.university.local);
  assert.equal(ev.nationalName, C.tournament.names.university.national);
  assert.equal(ev.tierId, C.tournament.tiers[ev.tier].id);
  assert.equal(typeof ev.choked, 'boolean');
  assert.equal(typeof ev.upset, 'boolean');
});

// ---------------------------------------------------------------------------
// 純粋さと再現性
// ---------------------------------------------------------------------------

test('純粋さ：入力の player・rng を変えない、同じ入力なら同じ結果、JSON で写して続けられる', () => {
  const input = baseInput({ player: makePlayer('pitcher', 79, ['chokes', 'bigStage']), schoolType: 'poor', teammateBonus: B3, bestTier: 1 });
  const rng = R.create(123);
  const beforeInput = json(input);
  const beforeRng = json(rng);
  const a = T.play(input, rng);
  const b = T.play(json(input), json(rng));
  assert.deepEqual(json(input), beforeInput);
  assert.deepEqual(json(rng), beforeRng);
  assert.deepEqual(json(a), json(b));
  assert.notDeepEqual(json(a.rng), beforeRng, '乱数は進む');
  assert.notEqual(a.player, input.player);
  assert.notEqual(a.player.stats, input.player.stats);

  // 連続で戦った結果が、途中で JSON に写しても同じ
  let r1 = R.create(9);
  let r2 = R.create(9);
  let p1 = input;
  let p2 = input;
  for (let i = 0; i < 50; i++) {
    const x = T.play(p1, r1);
    const y = T.play(json(p2), json(r2));
    assert.deepEqual(json(x), json(y));
    p1 = Object.assign({}, p1, { player: x.player, bestTier: x.bestTier });
    p2 = Object.assign({}, json(p2), { player: json(y.player), bestTier: y.bestTier });
    r1 = x.rng;
    r2 = json(y.rng);
  }
});

test('config は最後の引数：差し替えた config の表と名前を使う', () => {
  const alt = Dopa.createConfig({ tournament: { dist: { public: [0, 0, 0, 0, 1] }, names: { high: { local: '試験地方', national: '試験全国' } } } });
  const res = T.play(baseInput(), R.create(1), alt);
  assert.equal(res.event.tier, 4);
  assert.equal(res.event.localName, '試験地方');
  assert.equal(res.event.growth, 7);
  assert.deepEqual(json(T.distFor({ schoolType: 'public', teammateBonus: CAP }, alt)), [0, 0, 0, 0, 1]);
});
