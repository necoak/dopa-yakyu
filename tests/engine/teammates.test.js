'use strict';
// T-107：チームメイト（src/engine/teammates.js）と、節目の継承（src/engine/milestone.js の継承の枠）
// 企画書：チームメイト ＞ 成長ボーナス（評価ランクの表）、特殊能力の継承（継承率の表）、接待・超接待で作った選手 /
//         バランス設計 ＞ 社会人ルートが有利になりすぎない仕掛け（伸びしろ補正）
// 決定：D-053（連れていけるのは入団した選手だけ。補正 −5 はない）、D-006・D-024（接待・超接待は補正なし）、D-020（頼れる先輩込みで上限15%）、
//       D-022（ランクは切り捨て）、D-026（節目は 克服 → ひらめき → 継承）
// docs/api.md 4節 TeammateEntry、8節 teammatesJoined・abilityGained（source: 'inherit'、from）、9節 teammateEval・teammateBonusTotal
// M8（D-067・D-068）：同じ選手の重複の禁止とポジションの相性は teammates-m8.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');

const Dopa = loadEngine();
const C = Dopa.config;
const R = Dopa.core.rng;
const A = Dopa.core.abilities;
const M = Dopa.core.milestone;
const T = Dopa.core.teammates;
const EPS = 1e-9;
// エンジンは別の vm コンテキストで動くので、配列やオブジェクトは JSON にしてから比べる
const plain = (v) => (v === undefined ? v : json(v));
const deq = (a, b, msg) => assert.deepEqual(plain(a), plain(b), msg);

const saved = (over) => makeSaved(C, over);
// 総合 overall、補正 adj の通常モードの選手
const scored = (overall, adj, over) => saved(Object.assign({ overall, potentialAdjust: adj }, over || {}));
const entry = (id) => A.makeEntry(id, 'start', null, 0, null);

function makePlayer(over) {
  const kind = (over && over.kind) || 'batter';
  const stats = {};
  for (const s of C.player.stats[kind]) stats[s] = 30;
  return Object.assign(
    {
      id: 'pself0001',
      name: '自分',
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

// 継承率を必ず当たる（1）か、必ず外れる（0）にした config
const ALWAYS = Dopa.createConfig({ teammates: { inherit: { baseProb: 1 } } });
const NEVER = Dopa.createConfig({ teammates: { inherit: { baseProb: 0, samePositionAdd: 0, highSchoolDraftedAdd: 0 } } });
// M16（T-1601、Q2・Q4）：既定は成長ボーナスの合計の上限なし・特殊能力の持てる数の上限なし（null）。上限の決まりは M15 の値の
// config で確かめる（上限なしは m16-t1601.test.js）
const M15 = Dopa.createConfig({ teammates: { bonusCap: 0.15 } });
const ALWAYS5 = Dopa.createConfig({ teammates: { inherit: { baseProb: 1 } }, abilities: { maxCount: 5 } });

// ---------------------------------------------------------------------------
// 評価ランクと成長ボーナス
// ---------------------------------------------------------------------------

test('評価：score = 総合 + 伸びしろ補正。overall・potentialAdjust・score・rank・bonus を返す', () => {
  const e = T.evalOf(scored(64.3, 8));
  assert.equal(e.overall, 64.3);
  assert.equal(e.potentialAdjust, 8);
  assert.ok(Math.abs(e.score - 72.3) < EPS);
  assert.equal(e.rank, 'A');
  assert.equal(e.bonus, C.teammates.bonusByRank.A);
  deq(Object.keys(e).sort(), ['bonus', 'overall', 'potentialAdjust', 'rank', 'score']);
});

test('評価ランクの境目：切り捨てた score で決める（101 で SS、80 で S、79.99 で A、…、D以下は1%）', () => {
  const cases = [
    [72, 8, 'S', 0.05],
    [71.99, 8, 'A', 0.04],
    [70, 0, 'A', 0.04],
    [69.99, 0, 'B', 0.03],
    [60, 0, 'B', 0.03],
    [59.99, 0, 'C', 0.02],
    [50, 0, 'C', 0.02],
    [49.99, 0, 'D', 0.01],
    [40, 0, 'D', 0.01],
    [39.99, 0, 'E', 0.01],
    [25, 0, 'F', 0.01],
    [10, 0, 'G', 0.01],
    [3, -5, 'G', 0.01], // score が負でも最下位
    [92.99, 8, 'S', 0.05], // 100.99 は切り捨てて100で S
    [93, 8, 'SS', 0.06], // M14（X5、D-151 (5)）：101 以上は SS。M16（T-1601、Q2・D-184 (2)）：ボーナスは +6%
    [100, 8, 'SS', 0.06],
  ];
  for (const [ov, adj, rank, bonus] of cases) {
    const e = T.evalOf(scored(ov, adj));
    assert.equal(e.rank, rank, `${ov} + ${adj}`);
    assert.ok(Math.abs(e.bonus - bonus) < EPS, `${ov} + ${adj} → ${e.bonus}`);
    assert.equal(e.bonus, C.teammates.bonusByRank[rank]);
  }
});

test('評価：伸びしろ補正は保存データの値（高卒+8、大卒・高卒社会人+3、大卒社会人0。D-053：指名漏れの −5 はない）', () => {
  // 同じ総合 66 でも補正でランクが変わる
  assert.equal(T.evalOf(scored(66, 8)).rank, 'A');
  assert.equal(T.evalOf(scored(66, 3)).rank, 'B');
  assert.equal(T.evalOf(scored(66, 0)).rank, 'B');
  // 評価は保存データの値をそのまま使う（負の値が入っていてもそのまま。形の検査は save.js）
  const e = T.evalOf(scored(64, -5));
  assert.equal(e.potentialAdjust, -5);
  assert.equal(e.rank, 'C');
});

test('評価：接待・超接待で作った選手は補正なし（保存データに値が入っていても 0。D-006、D-024）', () => {
  for (const mode of ['easy', 'veryEasy']) {
    for (const adj of [8, -5, 0]) {
      const e = T.evalOf(scored(66, adj, { mode }));
      assert.equal(e.potentialAdjust, 0, mode);
      assert.equal(e.score, 66);
      assert.equal(e.rank, 'B');
    }
  }
  // 通常モードの選手は、どのモードのプレイに連れていっても同じ評価（評価は選手の作成モードだけで決まる）
  assert.equal(T.evalOf(scored(66, 8, { mode: 'normal' })).potentialAdjust, 8);
});

test('頼れる先輩：1人あたりのボーナスに +2%（ランクの値に足す）', () => {
  const e = T.evalOf(scored(65, 0, { abilities: ['reliableSenior'] }));
  assert.equal(e.rank, 'B');
  assert.ok(Math.abs(e.bonus - (C.teammates.bonusByRank.B + C.abilities.rare.reliableSenior.teammateBonusAdd)) < EPS);
  assert.ok(Math.abs(e.bonus - 0.05) < EPS);
  // D以下でも足す
  assert.ok(Math.abs(T.evalOf(scored(20, 0, { abilities: ['reliableSenior'] })).bonus - 0.03) < EPS);
});

test('合計：各人のボーナスの和。上限15%（上限 0.15 の config。頼れる先輩込み。D-020）。M16 の既定は上限なし', () => {
  const S = scored(80, 0);
  const A_ = scored(70, 0);
  const B = scored(60, 0);
  const senior = scored(70, 0, { abilities: ['reliableSenior'] }); // A + 2% = 6%
  assert.equal(T.bonusTotal([], M15), 0);
  assert.ok(Math.abs(T.bonusTotal([B, B, B], M15) - 0.09) < EPS);
  assert.ok(Math.abs(T.bonusTotal([S, A_, B], M15) - 0.12) < EPS);
  assert.equal(T.bonusTotal([S, S, S], M15), M15.teammates.bonusCap); // ちょうど15%
  assert.equal(T.bonusTotal([S, S, senior], M15), M15.teammates.bonusCap); // 16% → 15%
  assert.equal(T.bonusTotal([senior, senior, senior], M15), M15.teammates.bonusCap); // 18% → 15%
  assert.ok(Math.abs(T.bonusTotal([A_, senior], M15) - 0.10) < EPS);
  for (const list of [[S, S, S], [senior, senior, senior], [S, senior]]) {
    assert.ok(T.bonusTotal(list, M15) <= M15.teammates.bonusCap + EPS);
  }
  // M16（上限なし）：和をそのまま（16%・18%）
  assert.ok(Math.abs(T.bonusTotal([S, S, senior]) - 0.16) < EPS);
  assert.ok(Math.abs(T.bonusTotal([senior, senior, senior]) - 0.18) < EPS);
});

test('合計（相性なし）：teammateBonusTotal は重複の検査をしない（同じ id を3人でも和に上限。M8 でも互換のために残す）', () => {
  const s = scored(72, 8, { id: 'psame0001' }); // S
  assert.equal(T.bonusTotal([s, s, s], M15), M15.teammates.bonusCap);
  assert.ok(Math.abs(T.bonusTotal([s, s, s]) - 0.15) < EPS); // M16（上限なし）：5% × 3
  // 選ぶとき（join）は同じ選手を2つ以上の枠に入れられない（D-067）
  assert.throws(() => T.join([s, s, s], makePlayer()), (e) => e.code === 'BAD_ACTION');
});

// ---------------------------------------------------------------------------
// チームメイトを決める（chooseTeammates の中身）
// ---------------------------------------------------------------------------

test('join：TeammateEntry と teammatesJoined（0人でも出す）', () => {
  const me = makePlayer(); // 遊撃手
  const zero = T.join([], me);
  deq(zero.teammates, []);
  assert.equal(zero.bonusTotal, 0);
  deq(json(zero.event), { type: 'teammatesJoined', teammates: [], bonusTotal: 0 });

  const a = saved({ id: 'pa', name: 'エース', abilities: ['bigStage', 'talent:arm'], overall: 64, potentialAdjust: 8 });
  const b = saved({ id: 'pb', name: 'ベンチ', overall: 32, potentialAdjust: 3, draftRank: 6, route: 'workHigh' });
  const snapshot = json([a, b]);
  const j = T.join([a, b], me);
  deq(json([a, b]), snapshot, '入力を書き換えない');
  deq(Object.keys(j.teammates[0]).sort(), ['abilities', 'eval', 'highSchoolDrafted', 'id', 'inherited', 'kind', 'match', 'name', 'position'].sort());
  assert.equal(j.teammates[0].highSchoolDrafted, true);
  assert.equal(j.teammates[1].highSchoolDrafted, false);
  deq(j.teammates[0].abilities, ['bigStage', 'talent:arm']);
  assert.notEqual(j.teammates[0].abilities, a.abilities, '元の配列は持たない');
  assert.equal(j.teammates[0].inherited, null);
  deq(j.teammates[0].eval, T.evalOf(a));
  deq(j.teammates[0].match, T.matchOf(me, a));
  assert.equal(j.event.type, 'teammatesJoined');
  // M8（D-068）：どちらも遊撃手（自分と同じポジション）なので 1.5倍
  const same = C.teammates.positionMatch.same.mult;
  deq(json(j.event.teammates), [
    { id: 'pa', name: 'エース', evalRank: 'A', match: 'same', mult: same, baseBonus: C.teammates.bonusByRank.A, bonus: C.teammates.bonusByRank.A * same },
    { id: 'pb', name: 'ベンチ', evalRank: 'E', match: 'same', mult: same, baseBonus: C.teammates.bonusByRank.E, bonus: C.teammates.bonusByRank.E * same }, // 32 + 3 = 35
  ]);
  assert.ok(Math.abs(j.bonusTotal - 0.075) < EPS);
  assert.equal(j.event.bonusTotal, j.bonusTotal);
  assert.equal(T.bonusTotalFor(me, [a, b]), j.bonusTotal);
});

test('join：高卒で入団したかは route（入団したドラフト）が high のときだけ。高校で拒否して大学で入団した選手は当たらない', () => {
  assert.equal(T.isHighSchoolDrafted(saved({ route: 'high', drafted: true })), true);
  assert.equal(T.isHighSchoolDrafted(saved({ route: 'university', drafted: true, potentialAdjust: 3 })), false);
  assert.equal(T.isHighSchoolDrafted(saved({ route: 'workHigh', drafted: true })), false);
  // 高校で指名されて拒否（経歴の高校は drafted: true、decision: 'refuse'）、大学で入団
  const refused = saved({ route: 'university', potentialAdjust: 3, draftAge: 22 });
  refused.career[1].draft.decision = 'refuse';
  refused.career.push({ stage: 'university', school: { type: 'public', name: '若葉台大' }, regularYear: 1, tiers: [1, 1, 2, 2], bestTier: 2, draft: { kind: 'university', scout: 82, line: 81, drafted: true, rank: 5, decision: 'join' } });
  assert.equal(T.isHighSchoolDrafted(refused), false);
  assert.equal(T.join([refused], makePlayer()).teammates[0].highSchoolDrafted, false);
});

test('join：4人以上や、形の正しくない選手は BAD_ACTION', () => {
  const me = makePlayer();
  const four = ['p1', 'p2', 'p3', 'p4'].map((id) => saved({ id }));
  assert.throws(() => T.join(four, me), (e) => e.code === 'BAD_ACTION');
  assert.throws(() => T.join('x', me), (e) => e.code === 'BAD_ACTION');
  assert.throws(() => T.join([{ id: 'p1' }], me), (e) => e.code === 'BAD_ACTION');
  assert.throws(() => T.join([saved({ kind: 'pitcher', position: 'short' })], me), (e) => e.code === 'BAD_ACTION');
  assert.throws(() => T.join([saved({ v: 99 })], me), (e) => e.code === 'BAD_ACTION');
});

// ---------------------------------------------------------------------------
// 継承
// ---------------------------------------------------------------------------

function teammate(over) {
  return T.toEntry(saved(Object.assign({ id: 'pmate0001', name: '先輩', abilities: ['bigStage'] }, over || {})), makePlayer());
}

test('継承率：基本15%、同じポジション+10%、高卒で指名+5%', () => {
  const me = makePlayer(); // 遊撃手
  const other = { position: 'catcher', highSchoolDrafted: false };
  assert.ok(Math.abs(T.inheritProb(me, other) - 0.15) < EPS);
  assert.ok(Math.abs(T.inheritProb(me, { position: 'short', highSchoolDrafted: false }) - 0.25) < EPS);
  assert.ok(Math.abs(T.inheritProb(me, { position: 'catcher', highSchoolDrafted: true }) - 0.20) < EPS);
  assert.ok(Math.abs(T.inheritProb(me, { position: 'short', highSchoolDrafted: true }) - 0.30) < EPS);
  // 投手どうしも同じポジション
  const p = makePlayer({ kind: 'pitcher' });
  assert.ok(Math.abs(T.inheritProb(p, { position: 'pitcher', highSchoolDrafted: false }) - 0.25) < EPS);
});

test('継承率：実際の当たりの割合が表どおり（基本・同ポジション・高卒・両方）', () => {
  const cases = [
    [{ position: 'catcher', route: 'university', potentialAdjust: 3 }, 0.15],
    [{ position: 'short', route: 'university', potentialAdjust: 3 }, 0.25],
    [{ position: 'catcher', route: 'high' }, 0.20],
    [{ position: 'short', route: 'high' }, 0.30],
  ];
  let seed = 100;
  for (const [over, p] of cases) {
    const mate = teammate(over);
    let rng = R.create(seed++);
    const n = 20000;
    let hit = 0;
    for (let i = 0; i < n; i++) {
      const res = T.rollInherit({ player: makePlayer(), teammates: [mate], stage: 'high', year: 3 }, rng);
      rng = res.rng;
      if (res.events.length > 0) hit++;
    }
    assertRate(hit, n, p, JSON.stringify(over));
  }
});

test('継承：得たら abilityGained（source: inherit、from 付き）、選手に足し、そのチームメイトに inherited を付ける', () => {
  const mate = teammate({ abilities: ['bigStage'] });
  const me = makePlayer();
  const res = T.rollInherit({ player: me, teammates: [mate], stage: 'junior', year: 3 }, R.create(1), ALWAYS);
  assert.equal(res.events.length, 1);
  const e = res.events[0];
  assert.equal(e.type, 'abilityGained');
  assert.equal(e.source, 'inherit');
  deq(json(e.from), { id: 'pmate0001', name: '先輩' });
  deq(json(e.ability), { id: 'bigStage', kind: 'rare', source: 'inherit', from: { id: 'pmate0001', name: '先輩' }, stage: 'junior', year: 3 });
  deq(res.player.abilities.map((a) => a.id), ['bigStage']);
  deq(json(res.player.abilities[0]), json(e.ability));
  assert.equal(res.teammates[0].inherited, 'bigStage');
  // 入力は変えない
  assert.equal(mate.inherited, null);
  deq(me.abilities, []);
});

test('継承：1人から受け継ぐのは1プレイに1つまで（2回目の節目からは抽選もしない）', () => {
  const mate = teammate({ abilities: ['bigStage', 'zoneBody', 'practiceDemon', 'talent:power'] });
  let player = makePlayer();
  let teammates = [mate];
  let rng = R.create(2);
  for (const [stage, year] of [['elementary', 6], ['junior', 3], ['high', 3], ['university', 4]]) {
    const before = json(rng);
    const res = T.rollInherit({ player, teammates, stage, year }, rng, ALWAYS);
    if (stage === 'elementary') {
      assert.equal(res.events.length, 1);
    } else {
      deq(res.events, []);
      deq(json(res.rng), before, '受け継ぎ済みのチームメイトでは乱数を引かない');
    }
    player = res.player;
    teammates = res.teammates;
    rng = res.rng;
  }
  assert.equal(player.abilities.length, 1);
  assert.equal(player.abilities[0].id, teammates[0].inherited);
});

test('継承：同じ特殊能力を持つ3人を連れていけば、それぞれから1つずつ（違うもの）受け継げる', () => {
  // M8（D-067）：同じ選手は1枠だけなので、id の違う3人にする
  const s = (id) => saved({ id, name: '三つ子', abilities: ['bigStage', 'zoneBody', 'practiceDemon'] });
  const { teammates } = T.join([s('pdup1'), s('pdup2'), s('pdup3')], makePlayer());
  const res = T.rollInherit({ player: makePlayer(), teammates, stage: 'high', year: 3 }, R.create(3), ALWAYS);
  const got = res.player.abilities.map((a) => a.id).sort();
  deq(got, ['bigStage', 'practiceDemon', 'zoneBody']);
  deq(res.teammates.map((t) => t.inherited).sort(), got);
});

test('継承の候補：マイナス以外、まだ持っていないもの。「〇〇の才」は自分にその能力があるときだけ', () => {
  const abilities = ['talent:velocity', 'talent:power', 'talent:control', 'chokes', 'injuryProne', 'bigStage', 'unknownThing', 'talent:nothing'];
  const mate = teammate({ abilities });
  const batter = makePlayer();
  deq(T.inheritCandidates(batter, mate), ['talent:power', 'bigStage']);
  const pitcher = makePlayer({ kind: 'pitcher' });
  deq(T.inheritCandidates(pitcher, mate), ['talent:velocity', 'talent:control', 'bigStage']);
  // 持っているものは除く
  const owner = makePlayer({ abilities: [entry('bigStage')] });
  deq(T.inheritCandidates(owner, mate), ['talent:power']);
  // 候補がなければ抽選しない（乱数も引かない）
  const onlyMinus = teammate({ abilities: ['chokes', 'talent:velocity'] });
  const rng = R.create(4);
  const res = T.rollInherit({ player: batter, teammates: [onlyMinus], stage: 'high', year: 3 }, rng, ALWAYS);
  deq(res.events, []);
  deq(json(res.rng), json(rng));
  assert.equal(res.teammates[0].inherited, null);
});

test('継承：野手は剛腕の才を何度回しても受け継がない、マイナス能力も受け継がない', () => {
  const mate = teammate({ abilities: ['talent:velocity', 'chokes', 'plateau'] });
  let rng = R.create(5);
  for (let i = 0; i < 2000; i++) {
    const res = T.rollInherit({ player: makePlayer(), teammates: [mate], stage: 'high', year: 3 }, rng, ALWAYS);
    rng = res.rng;
    deq(res.events, []);
  }
});

test('継承：候補から等確率で1つ', () => {
  const mate = teammate({ abilities: ['bigStage', 'zoneBody', 'talent:power'] });
  let rng = R.create(6);
  const counts = { bigStage: 0, zoneBody: 0, 'talent:power': 0 };
  const n = 12000;
  for (let i = 0; i < n; i++) {
    const res = T.rollInherit({ player: makePlayer(), teammates: [mate], stage: 'high', year: 3 }, rng, ALWAYS);
    rng = res.rng;
    counts[res.teammates[0].inherited]++;
  }
  for (const id of Object.keys(counts)) assertRate(counts[id], n, 1 / 3, id);
});

test('継承：特殊能力が5つなら abilityMissed（full。上限5の config。M16 の既定は上限なし）。受け継いだことにならない', () => {
  const five = ['talent:power', 'talent:arm', 'talent:eye', 'zoneBody', 'practiceDemon'].map(entry);
  const me = makePlayer({ abilities: five });
  const mate = teammate({ abilities: ['bigStage'] });
  const res = T.rollInherit({ player: me, teammates: [mate], stage: 'high', year: 3 }, R.create(7), ALWAYS5);
  deq(json(res.events), [{ type: 'abilityMissed', abilityId: 'bigStage', source: 'inherit', reason: 'full' }]);
  assert.equal(res.player.abilities.length, ALWAYS5.abilities.maxCount);
  assert.equal(res.player, me);
  assert.equal(res.teammates[0].inherited, null);
});

test('継承：3人から順に。途中で5つになったら残りは abilityMissed（上限5の config。M16 の既定は上限なし）', () => {
  const four = ['talent:power', 'talent:arm', 'talent:eye', 'zoneBody'].map(entry);
  const mates = [
    teammate({ id: 'p1', name: '一', abilities: ['bigStage'] }),
    teammate({ id: 'p2', name: '二', abilities: ['practiceDemon'] }),
    teammate({ id: 'p3', name: '三', abilities: ['limitless'] }),
  ];
  const res = T.rollInherit({ player: makePlayer({ abilities: four }), teammates: mates, stage: 'high', year: 3 }, R.create(8), ALWAYS5);
  deq(res.events.map((e) => e.type), ['abilityGained', 'abilityMissed', 'abilityMissed']);
  deq(res.events[0].from, { id: 'p1', name: '一' });
  deq(res.teammates.map((t) => t.inherited), ['bigStage', null, null]);
  assert.equal(res.player.abilities.length, 5);
});

test('継承：外れれば何も起きない（チームメイトなしでも動く）', () => {
  const res = T.rollInherit({ player: makePlayer(), teammates: [teammate()], stage: 'high', year: 3 }, R.create(9), NEVER);
  deq(res.events, []);
  assert.equal(res.teammates[0].inherited, null);
  const none = T.rollInherit({ player: makePlayer(), teammates: [], stage: 'high', year: 3 }, R.create(9));
  deq(none.events, []);
  deq(none.teammates, []);
});

test('節目の抽選に継承を入れる：最後に abilityGained（inherit）、teammates を返す', () => {
  const mate = teammate({ abilities: ['bigStage'] });
  const hook = T.inheritHook([mate], 'high', 3);
  const res = M.run({ player: makePlayer(), stage: 'high', year: 3, schoolType: 'public', inherit: hook }, R.create(10), ALWAYS);
  const last = res.events[res.events.length - 1];
  assert.equal(res.events[0].type, 'milestone');
  assert.equal(last.type, 'abilityGained');
  assert.equal(last.source, 'inherit');
  deq(last.from, { id: 'pmate0001', name: '先輩' });
  assert.equal(last.ability.stage, 'high');
  assert.equal(last.ability.year, 3);
  assert.equal(res.teammates[0].inherited, 'bigStage');
  assert.ok(res.player.abilities.some((a) => a.id === 'bigStage' && a.source === 'inherit'));
  // 節目でない段階では何もしない（継承もしない）
  const none = M.run({ player: makePlayer(), stage: 'workHigh', year: 3, schoolType: 'public', inherit: hook }, R.create(10), ALWAYS);
  deq(none.events, []);
  assert.equal(none.teammates, undefined);
});

test('節目の抽選に継承を入れる：ひらめきで得たものは継承の候補から外れる（克服 → ひらめき → 継承）', () => {
  // ひらめきを必ずレアに当て、候補のレアを1つだけにする
  const cfg = Dopa.createConfig({
    acquisition: { inspirationTalentProb: 0, inspirationRareProb: 1 },
    teammates: { inherit: { baseProb: 1 } },
  });
  const allRare = A.rareIds(cfg);
  const owned = allRare.filter((id) => id !== 'bigStage').slice(0, 4).map(entry);
  const me = makePlayer({ abilities: owned.slice(0, 3) });
  // ひらめきでレアのどれかが入るので、チームメイトの持つ bigStage はひらめきで取られていれば候補にならない
  const mate = teammate({ abilities: ['bigStage'] });
  let rng = R.create(11);
  for (let i = 0; i < 300; i++) {
    const res = M.run({ player: me, stage: 'high', year: 3, schoolType: 'public', inherit: T.inheritHook([mate], 'high', 3) }, rng, cfg);
    rng = res.rng;
    const ids = res.player.abilities.map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length, '同じ能力を2つ持たない');
    const inspired = res.events.find((e) => e.type === 'abilityGained' && e.source === 'inspiration');
    const inherited = res.events.find((e) => e.type === 'abilityGained' && e.source === 'inherit');
    if (inspired && inspired.ability.id === 'bigStage') assert.equal(inherited, undefined);
    else assert.ok(inherited);
  }
});

test('再現性：同じ乱数と入力なら同じ結果。入力と乱数の状態は書き換えない', () => {
  const mates = [teammate({ id: 'p1', abilities: ['bigStage', 'talent:power'] }), teammate({ id: 'p2', position: 'catcher', abilities: ['zoneBody'] })];
  const me = makePlayer({ abilities: [entry('chokes')] });
  const snap = json({ mates, me });
  const rng = R.create(12);
  const before = json(rng);
  const a = T.rollInherit({ player: me, teammates: mates, stage: 'high', year: 3 }, rng);
  const b = T.rollInherit({ player: me, teammates: mates, stage: 'high', year: 3 }, rng);
  deq(json(a), json(b));
  deq(json(rng), before);
  deq(json({ mates, me }), snap);
  // 1つのチームメイトにつき、当たりの判定で1つ、当たればどれかで1つ
  const n = 5000;
  let r = R.create(13);
  for (let i = 0; i < n; i++) {
    const res = T.rollInherit({ player: me, teammates: mates, stage: 'high', year: 3 }, r);
    let expected = r;
    const s = R.stream(r);
    for (const t of mates) {
      const p = T.inheritProb(me, t);
      if (s.chance(p)) s.float();
    }
    expected = s.state();
    deq(json(res.rng), json(expected));
    r = res.rng;
  }
});

test('join：保存データは normalizePlayer の結果を写す（知らない特殊能力の識別子・重なりは落とす。T-108）', () => {
  const s = saved({ id: 'pnorm', abilities: ['bigStage', 'unknownAbility', 'bigStage', 'talent:arm'] });
  s.extraField = 'x';
  const j = T.join([s], makePlayer());
  deq(j.teammates[0].abilities, ['bigStage', 'talent:arm']);
  deq(j.teammates[0].abilities, Dopa.core.save.normalizePlayer(s).abilities);
  assert.equal(j.teammates[0].extraField, undefined);
  deq(j.teammates[0].eval, T.evalOf(Dopa.core.save.normalizePlayer(s)));
});
