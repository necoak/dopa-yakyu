'use strict';
// T-1403（M14 の X5 の仕組み。調整はまだ。D-151・D-149・D-152 (3)。docs/api.md 18節）
// - config：breakthrough（modes ['normal']・cap 120・role 'regular'・minTier 全段階3・label）、stats.ranks の SS（101以上）、
//   teammates.bonusByRank.SS、球速の高校以上の上限170、伸びの「上限」の札の文、save.breakthroughPlayerVersion、
//   configPatches.reference の M13 までの値（D-149 (1)）
// - player.breakthroughs、能力ごとの上限（core.slot.applyGain の opts.cap。Dopa.engine.statCapOf）をスロット・大会・入団時の伸びで使う
// - playTournament の突破（乱数を引かない）とイベント breakthrough、YearRecord.breakthrough
// - 保存：100を超える能力か総合がある選手だけ v: 2。parse・addPlayer・replacePlayer は v1（0〜100）と v2（0〜120）を読む
// - sim：SimReport.extra.breakthrough、judge.X4・X5、stage2 の goals（M14 の目標）
// 突破のない設定（M13 の値）で乱数の並びと state が M14 の前と同じことは、rng の要約のテスト（helpers/rng-digest.js の
// withM13Values。m9-t921・m10・m12・m13-t1306）で確かめる
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { makeSaved } = require('./helpers/saved.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const S = Dopa.save;
const V = Dopa.view;
const core = Dopa.core;
const json = (v) => JSON.parse(JSON.stringify(v));
const deq = (a, b, m) => assert.deepStrictEqual(json(a), json(b), m);
const STAGES = Object.keys(C.timeline.stages);
const BATTER = C.player.stats.batter;

// どの段でも突破する config（大会の段の条件をなくす。突破の流れを確かめるため）
const ANY_TIER = Dopa.createConfig({ breakthrough: { minTier: Object.fromEntries(STAGES.map((s) => [s, 0])) } });
// 突破しない config（M13 と同じ）
const NO_BREAK = Dopa.createConfig({ breakthrough: { modes: [] } });

function codeOf(fn) {
  try {
    fn();
  } catch (e) {
    return e.code;
  }
  return null;
}

// 野手の選手（stats は over で上書き）
function batter(over, breakthroughs) {
  const stats = {};
  for (const s of BATTER) stats[s] = 60;
  Object.assign(stats, over || {});
  const p = { id: 'ptest0001', name: 'テスト', kind: 'batter', position: 'short', pitcherStyle: null, growthType: 'normal', growthTypeRevealed: false, genius: false, initialStats: Object.assign({}, stats), stats, abilities: [] };
  if (breakthroughs !== undefined) p.breakthroughs = breakthroughs;
  return p;
}

// 自動プレイで phase が 'tournament' になった最初の state（mode・stage を指定）
function toTournament(seed, mode, stage, config) {
  let s = E.newGame({ seed, now: 0 }, config).state;
  const opts = { mode, policy: 'smart', position: 'short' };
  for (let i = 0; i < 400 && s.phase !== 'result'; i++) {
    if (s.phase === 'tournament' && (!stage || s.career.stage === stage)) return s;
    s = E.step(s, Dopa.sim.autoAction(s, opts, config), config).state;
  }
  return null;
}

// ---------------------------------------------------------------------------
// config
// ---------------------------------------------------------------------------

test('config：breakthrough の値（docs/api.md 18.10）と、SS・球速・札の文・保存の版', () => {
  deq(C.breakthrough, {
    modes: ['normal'],
    cap: 120,
    role: 'regular',
    minTier: { elementary: 3, junior: 3, high: 3, university: 3, workHigh: 3, workUniv: 3 },
    label: '限界突破',
  });
  deq(Object.keys(C.breakthrough.minTier).sort(), STAGES.slice().sort(), '全段階に境目の段がある');
  for (const s of STAGES) assert.ok(C.breakthrough.minTier[s] >= 0 && C.breakthrough.minTier[s] < C.tournament.tiers.length, s);
  assert.ok(Object.prototype.hasOwnProperty.call(C.schools.roles, C.breakthrough.role));
  for (const m of C.breakthrough.modes) assert.ok(Object.prototype.hasOwnProperty.call(C.modes, m), m);
  deq(C.stats.ranks[0], { rank: 'SS', min: 101 });
  // M16（T-1601、Q2・D-184 (2)）：SS は +6%（M14 では S と同じ +5%。参照モードは +5% のまま）
  assert.equal(C.teammates.bonusByRank.SS, 0.06);
  const refTm = Dopa.createConfig(Dopa.configPatches.reference).teammates;
  assert.equal(refTm.bonusByRank.SS, refTm.bonusByRank.S, '参照モードの SS のボーナスは S と同じ');
  for (const s of ['high', 'university', 'workHigh', 'workUniv']) assert.equal(C.player.velocity.byStage[s].cap, 170, s);
  assert.equal(C.player.velocity.byStage.elementary.cap, 115);
  assert.equal(C.player.velocity.byStage.junior.cap, 140);
  assert.equal(C.slot.gainNotes.capped, '能力の上限 {cap} に届いた');
  assert.equal(C.save.breakthroughPlayerVersion, 2);
  assert.equal(C.save.playerVersion, 1);
  assert.equal(C.save.storeVersion, 1, 'Store の版は1のまま');
  // T-1405（M14 の X4、D-152 (1)）：接待・超接待の上限も100（T-1403 までは85・75）
  assert.equal(C.modes.easy.statCap, 100);
  assert.equal(C.modes.veryEasy.statCap, 100);
});

test('configPatches.reference：M13 までの値を固定し、突破なし（D-149 (1)）', () => {
  const R = Dopa.createConfig(Dopa.configPatches.reference);
  assert.equal(R.modes.easy.statCap, 85);
  assert.equal(R.modes.easy.growthMult, 0.8);
  assert.equal(R.modes.veryEasy.statCap, 75);
  assert.equal(R.modes.veryEasy.growthMult, 0.65);
  assert.equal(R.modes.easy.draftLineShift, -10);
  assert.equal(R.modes.veryEasy.draftLineShift, -16);
  deq(R.genius.veryEasy, { prob: 0.2, initialBonus: 5, tripleOrBetterMult: 1.2, startingRareCount: 0 });
  deq(R.breakthrough.modes, []);
  // 既定値を変えても参照モードは M13 の値のまま（T-1405 で既定値を変えたときに効く）
  const moved = Dopa.createConfig({ modes: { easy: { statCap: 100, growthMult: 0.9 }, veryEasy: { statCap: 100 } }, genius: { veryEasy: { prob: 0.1 } } }, Dopa.configPatches.reference);
  assert.equal(moved.modes.easy.statCap, 85);
  assert.equal(moved.modes.easy.growthMult, 0.8);
  assert.equal(moved.modes.veryEasy.statCap, 75);
  assert.equal(moved.genius.veryEasy.prob, 0.2);
});

// ---------------------------------------------------------------------------
// 能力ごとの上限
// ---------------------------------------------------------------------------

test('statCapOf：突破した能力は breakthrough.cap、ほかはモードの上限。キーのない古い選手は壁。知らないモードはエラー', () => {
  const p = batter({}, ['power']);
  assert.equal(E.statCapOf(p, 'power', 'normal'), 120);
  assert.equal(E.statCapOf(p, 'contact', 'normal'), 100);
  // T-1405：接待・超接待の壁も100（突破はしないので、突破した能力を持つ選手でも100）
  assert.equal(E.statCapOf(p, 'contact', 'easy'), 100);
  assert.equal(E.statCapOf(p, 'contact', 'veryEasy'), 100);
  const capped = Dopa.createConfig({ modes: { easy: { statCap: 85 }, veryEasy: { statCap: 75 } } });
  assert.equal(E.statCapOf(p, 'contact', 'easy', capped), 85, 'モードの statCap を読む');
  assert.equal(E.statCapOf(p, 'contact', 'veryEasy', capped), 75);
  assert.equal(E.statCapOf(batter({}), 'power', 'normal'), 100, 'breakthroughs のない選手');
  assert.equal(E.statCapOf(batter({}, []), 'power', 'normal'), 100);
  assert.equal(E.statCapOf(p, 'power', 'normal', Dopa.createConfig({ breakthrough: { cap: 110 } })), 110, 'config の値');
  assert.throws(() => E.statCapOf(batter({}), 'power', 'nope'));
});

test('applyGain：opts.cap で切る（突破後は120まで伸びる）。80以上の半分・伸びしろ無限はそのまま。cap を省くとモードの上限', () => {
  const A = core.slot.applyGain;
  // 突破した能力：100 から伸びる（80以上なので半分）
  let r = A(100, 6, { mode: 'normal', limitless: false, cap: 120 });
  deq(r, { gain: 3, after: 103, halved: true, capped: false });
  r = A(100, 6, { mode: 'normal', limitless: true, cap: 120 });
  deq(r, { gain: 6, after: 106, halved: false, capped: false }, '伸びしろ無限は半分にならない');
  r = A(118, 8, { mode: 'normal', limitless: false, cap: 120 });
  deq(r, { gain: 2, after: 120, halved: true, capped: true });
  r = A(120, 8, { mode: 'normal', limitless: true, cap: 120 });
  deq(r, { gain: 0, after: 120, halved: false, capped: true });
  // 突破していない能力：壁で止まる
  r = A(99, 6, { mode: 'normal', limitless: false, cap: 100 });
  deq(r, { gain: 1, after: 100, halved: true, capped: true });
  deq(A(99, 6, { mode: 'normal', limitless: false }), r, 'cap を省くとモードの上限');
  deq(A(99, 6, { mode: 'normal', limitless: false, cap: null }), r);
  // T-1405：接待も100が壁（85 では止まらない）。statCap を85にした config ではそこで切る
  deq(A(84, 6, { mode: 'easy', limitless: true }), { gain: 6, after: 90, halved: false, capped: false });
  deq(A(99, 6, { mode: 'easy', limitless: true }), { gain: 1, after: 100, halved: false, capped: true });
  deq(A(84, 6, { mode: 'easy', limitless: true }, Dopa.createConfig({ modes: { easy: { statCap: 85 } } })), { gain: 1, after: 85, halved: false, capped: true });
});

test('スロット：突破した能力は100を超えて120まで伸び、突破していない能力は100で止まる（伸びの値と乱数は上限で変わらない）', () => {
  // M16（T-1601、Q3）：ゾーンの年の保証は上限に届いた能力を候補にしない（上限で乱数の並びが変わる）ので、この比べは
  // 保証なし（M15 の値）の config で行う。保証と上限の関係は m16-t1601.test.js
  const C = Dopa.createConfig({ zone: { guaranteeTripleOrBetter: false } });
  const statsAtWall = {};
  for (const s of BATTER) statsAtWall[s] = 100;
  let rng = core.rng.create(11);
  let over = 0;
  for (let i = 0; i < 300; i++) {
    const p = batter(Object.assign({}, statsAtWall, { power: 100 + (i % 21) }), ['power']);
    const input = { player: p, mode: 'normal', stage: 'high', year: 1, zone: i % 3 === 0, schoolMult: 1.4, teammateBonus: 0.15 };
    const r = core.slot.spin(input, rng, C);
    // 突破しない config では同じ乱数で同じ役・同じ乱数の進み方（上限は乱数を使わない）
    const q = core.slot.spin(Object.assign({}, input, { player: batter(p.stats, []) }), rng, C);
    deq(r.rng, q.rng);
    deq(r.events[0].reels.map((x) => [x.outcome, x.roll]), q.events[0].reels.map((x) => [x.outcome, x.roll]));
    for (const reel of r.events[0].reels) {
      if (reel.stat === 'power') {
        assert.ok(reel.after <= 120 && reel.after >= reel.before, 'power ' + reel.after);
        if (reel.after > 100) over++;
        if (reel.roll > 0) assert.equal(reel.halved, true, '80以上は半分');
      } else {
        assert.equal(reel.after, 100, reel.stat);
        assert.equal(reel.capped, reel.roll > 0, reel.stat);
      }
    }
    rng = r.rng;
  }
  assert.ok(over > 100, '突破した能力が100を超えた回 ' + over);
});

test('入団時の伸び：能力ごとの上限で切る（突破した能力は伸び、壁の能力は上限）', () => {
  const p = batter({ contact: 100, power: 100, speed: 50 }, ['power']);
  const r = core.draft.applyJoinBonus({ player: p, rank: 1, mode: 'normal' }, C);
  // 1位 +3 × 通常 1.0。80以上は半分
  assert.equal(r.player.stats.power, 101.5);
  assert.equal(r.player.stats.contact, 100);
  assert.equal(r.player.stats.speed, 53);
  assert.ok(r.event.capped.includes('contact') && !r.event.capped.includes('power'));
  assert.ok(r.event.halved.includes('power'));
  deq(r.player.breakthroughs, ['power'], '突破した能力はそのまま');
});

// ---------------------------------------------------------------------------
// 突破の決まり（core.tournament.breakthroughOf）
// ---------------------------------------------------------------------------

test('breakthroughOf：通常・レギュラー・段が境目以上のときだけ、壁に届いた能力を能力の並び順にすべて', () => {
  const B = core.tournament.breakthroughOf;
  const p = batter({ eye: 100, contact: 100, power: 99.99, arm: 100 });
  const base = { player: p, mode: 'normal', stage: 'high', role: 'regular', tier: 3 };
  deq(B(base, C), ['contact', 'arm', 'eye'], '能力の並び順（contact → arm → eye）');
  deq(B(Object.assign({}, base, { tier: 4 }), C), ['contact', 'arm', 'eye']);
  deq(B(Object.assign({}, base, { tier: 2 }), C), [], '段の境目の1つ下');
  deq(B(Object.assign({}, base, { role: 'bench' }), C), [], 'ベンチ入りは突破しない');
  deq(B(Object.assign({}, base, { role: null }), C), ['contact', 'arm', 'eye'], '立場を省くとレギュラー');
  for (const mode of ['easy', 'veryEasy']) deq(B(Object.assign({}, base, { mode }), C), [], mode + ' は突破しない');
  // 接待・超接待の上限を100にしても突破しない（T-1405 で既定値も100。明示した config でも確かめる）
  const X4 = Dopa.createConfig({ modes: { easy: { statCap: 100 }, veryEasy: { statCap: 100 } } });
  for (const mode of ['easy', 'veryEasy']) deq(B(Object.assign({}, base, { mode }), X4), [], mode + '（上限100）');
  // すでに突破した能力は数えない
  deq(B(Object.assign({}, base, { player: batter(p.stats, ['arm']) }), C), ['contact', 'eye']);
  // 突破していて120に届いた能力も、もう一度は突破しない
  deq(B(Object.assign({}, base, { player: batter({ arm: 120 }, ['arm']) }), C), []);
  // 段の境目は段階ごと（config の minTier）
  const X = Dopa.createConfig({ breakthrough: { minTier: { high: 4, university: 2 } } });
  deq(B(base, X), [], '高校の境目を4にすると段3では突破しない');
  deq(B(Object.assign({}, base, { tier: 4 }), X), ['contact', 'arm', 'eye']);
  deq(B(Object.assign({}, base, { stage: 'university', tier: 2 }), X), ['contact', 'arm', 'eye']);
  deq(B(base, NO_BREAK), [], 'modes が空なら突破しない（参照モード・M13 の値）');
  // 投手は投手の能力の並び
  const pit = Object.assign(batter(), { kind: 'pitcher', position: 'pitcher', pitcherStyle: 'power', stats: { velocity: 100, control: 50, stamina: 100, breaking: 100, stuff: 30 } });
  deq(B(Object.assign({}, base, { player: pit }), C), ['velocity', 'stamina', 'breaking']);
});

test('tournament.play：突破は伸びを足したあと。乱数を引かない（突破しない config と同じ rng・同じ tournament のイベント）', () => {
  let found = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const rng = core.rng.create(seed);
    const p = batter({ contact: 99, power: 100, speed: 97 });
    const input = { player: p, mode: 'normal', stage: 'high', year: 2, schoolType: 'elite', teammateBonus: 0.15, bestTier: -1, role: 'regular' };
    const a = core.tournament.play(input, rng, C);
    const b = core.tournament.play(input, rng, NO_BREAK);
    deq(a.rng, b.rng, '乱数の進み方は同じ');
    deq(a.event, b.event, 'tournament のイベントは同じ');
    deq(a.player.stats, b.player.stats, '伸びは同じ（突破は伸びのあと）');
    assert.equal(b.breakthrough, null);
    if (a.event.tier >= C.breakthrough.minTier.high) {
      found++;
      // 伸びを足したあとに壁に届いた能力（contact 99 + 段3の伸び → 100）も突破する。speed は届かないことがある
      const expect = BATTER.filter((s) => a.player.stats[s] >= 100);
      deq(a.breakthrough, { type: 'breakthrough', stage: 'high', year: 2, tier: a.event.tier, stats: expect, cap: 120, wall: 100 });
      deq(a.player.breakthroughs, expect);
      assert.ok(expect.includes('contact') && expect.includes('power'));
    } else {
      assert.equal(a.breakthrough, null);
      assert.equal(a.player.breakthroughs, undefined, '突破しなければ player にキーを足さない（元の選手のまま）');
    }
  }
  assert.ok(found >= 20, '段3以上の回 ' + found);
});

test('tournament.play：突破した能力は大会の伸びで100を超え、突破していない能力は100のまま', () => {
  const p = batter({ contact: 100, power: 100 }, ['power']);
  for (let i = 0; i < 50; i++) {
    const r = core.tournament.play({ player: p, mode: 'normal', stage: 'high', year: 1, schoolType: 'elite', role: 'bench' }, core.rng.create(i), C);
    assert.equal(r.player.stats.contact, 100);
    assert.equal(r.player.stats.power, 100 + r.event.gains.power);
    if (r.event.tier > 0) assert.ok(r.player.stats.power > 100);
    assert.equal(r.breakthrough, null, 'ベンチ入りは突破しない');
  }
});

// ---------------------------------------------------------------------------
// step（playTournament）：イベントの順番と YearRecord.breakthrough
// ---------------------------------------------------------------------------

test('step：突破は tournament のすぐあと（年の終わりのイベントより前）。YearRecord.breakthrough と player.breakthroughs', () => {
  let checked = 0;
  for (let seed = 1; seed <= 40 && checked < 12; seed++) {
    const stage = ['elementary', 'junior', 'high'][seed % 3];
    const s = toTournament(seed, 'normal', stage, ANY_TIER);
    if (!s) continue;
    const st = json(s);
    st.career.role = 'regular';
    st.player.stats.power = 100;
    st.player.stats.contact = 99.5;
    const r = E.step(st, { type: 'playTournament' }, ANY_TIER);
    const types = r.events.map((e) => e.type);
    assert.equal(types[0], 'tournament');
    assert.equal(types[1], 'breakthrough', types.join(','));
    const ev = r.events[1];
    assert.equal(ev.stage, st.career.stage);
    assert.equal(ev.year, st.career.year);
    assert.equal(ev.tier, r.events[0].tier);
    assert.equal(ev.cap, 120);
    assert.equal(ev.wall, 100);
    assert.ok(ev.stats.includes('power'));
    deq(ev.stats, BATTER.filter((x) => ev.stats.includes(x)), '能力の並び順');
    deq(r.state.player.breakthroughs, ev.stats);
    const rec = r.state.career.stages.find((x) => x.stage === ev.stage);
    const yr = rec.years.find((y) => y.year === ev.year);
    deq(yr.breakthrough, ev.stats);
    for (const y of rec.years) if (y !== yr) assert.equal(y.breakthrough, null);
    // 同じ state・同じ行動なら同じ結果。突破しない config と乱数の進み方は同じ
    deq(E.step(st, { type: 'playTournament' }, ANY_TIER), r);
    deq(E.step(st, { type: 'playTournament' }, NO_BREAK).state.rng, r.state.rng);
    checked++;
  }
  assert.ok(checked >= 6, '確かめた回 ' + checked);
});

test('step：YearRecord は年の始めに breakthrough: null。突破しない年は null のまま', () => {
  const s = toTournament(3, 'normal', 'junior', C);
  const yr = s.career.stages[s.career.stages.length - 1].years.slice(-1)[0];
  assert.equal(yr.breakthrough, null);
  assert.ok('breakthrough' in yr);
  deq(Object.keys(yr), ['year', 'spin', 'regular', 'role', 'luck', 'zone', 'injured', 'tier', 'release', 'breakthrough']);
});

test('キーのない古い state（player.breakthroughs・YearRecord.breakthrough なし）も最後まで進む（[] と読む）', () => {
  for (let seed = 1; seed <= 12; seed++) {
    let s = toTournament(seed, 'normal', 'junior', ANY_TIER);
    s = json(s);
    delete s.player.breakthroughs;
    for (const r of s.career.stages) for (const y of r.years) delete y.breakthrough;
    s.career.role = 'regular';
    s.player.stats.contact = 100;
    const opts = { mode: 'normal', policy: 'smart', position: 'short' };
    let first = true;
    for (let i = 0; i < 400 && s.phase !== 'result'; i++) {
      const r = E.step(s, Dopa.sim.autoAction(s, opts, ANY_TIER), ANY_TIER);
      if (first) {
        assert.equal(r.events[1].type, 'breakthrough');
        assert.equal(r.events[1].stats[0], 'contact');
        first = false;
      }
      s = r.state;
    }
    assert.equal(s.phase, 'result');
    for (const k of BATTER) assert.ok(s.player.stats[k] <= E.statCapOf(s.player, k, 'normal'), k);
  }
});

// ---------------------------------------------------------------------------
// 通しプレイ：突破が起きるのは通常・レギュラー・段が境目以上だけ。範囲と再現性
// ---------------------------------------------------------------------------

function playAll(seed, mode, bonus, config) {
  let s = E.newGame({ seed, now: 0, teammateBonus: bonus }, config).state;
  const opts = { mode, policy: seed % 2 ? 'random' : 'smart', position: ['short', 'pitcher', 'catcher', 'outfield'][seed % 4] };
  const log = [];
  for (let i = 0; i < 400 && s.phase !== 'result'; i++) {
    const action = Dopa.sim.autoAction(s, opts, config);
    const r = E.step(s, action, config);
    log.push({ before: s, action, events: r.events, after: r.state });
    s = r.state;
  }
  return { state: s, log };
}

test('通しプレイ（通常 +15%）：突破のイベントは決まりどおり。突破していない能力は100以下、突破した能力は120以下。同じ seed で同じ結果', () => {
  let breaks = 0;
  let over100 = 0;
  for (let seed = 1; seed <= 900; seed++) {
    const { state, log } = playAll(30000 + seed, 'normal', 0.15, C);
    const got = [];
    for (const x of log) {
      for (let k = 0; k < x.events.length; k++) {
        const e = x.events[k];
        if (e.type !== 'breakthrough') continue;
        breaks++;
        const t = x.events[k - 1];
        assert.equal(t.type, 'tournament', '直前は tournament');
        assert.equal(t.role, 'regular');
        assert.ok(t.tier >= C.breakthrough.minTier[t.stage], '段 ' + t.tier);
        assert.ok(e.stats.length >= 1);
        for (const st of e.stats) assert.ok(x.after.player.stats[st] >= 100);
        got.push(...e.stats);
      }
    }
    const kind = state.player.kind;
    deq(state.player.breakthroughs, got, 'player.breakthroughs はイベントの能力を起きた順につないだもの');
    for (const k of C.player.stats[kind]) {
      const v = state.player.stats[k];
      if (got.includes(k)) {
        assert.ok(v >= 100 && v <= 120, k + '=' + v);
        if (v > 100) over100++;
      } else assert.ok(v <= 100, k + '=' + v);
    }
    // YearRecord.breakthrough はイベントと同じ
    const fromYears = [];
    for (const r of state.career.stages) for (const y of r.years) if (y.breakthrough) fromYears.push(...y.breakthrough);
    deq(fromYears, got);
    if (got.length > 0 && seed % 3 === 0) deq(playAll(30000 + seed, 'normal', 0.15, C).state, state, '同じ seed で同じ結果');
  }
  assert.ok(breaks >= 3, '突破の回 ' + breaks);
  assert.ok(over100 >= 1, '100を超えた能力 ' + over100);
});

test('通しプレイ（接待・超接待）：突破しない', () => {
  for (const mode of ['easy', 'veryEasy']) {
    for (let seed = 1; seed <= 150; seed++) {
      const { state, log } = playAll(50000 + seed, mode, 0.15, C);
      for (const x of log) assert.ok(!x.events.some((e) => e.type === 'breakthrough'), mode);
      deq(state.player.breakthroughs, []);
      for (const k of C.player.stats[state.player.kind]) assert.ok(state.player.stats[k] <= C.modes[mode].statCap);
    }
  }
});

// ---------------------------------------------------------------------------
// 表示：SS・gainNote の cap・球速170・チームメイトの評価
// ---------------------------------------------------------------------------

test('view：rank は切り捨てて101以上で SS（能力・総合）。gainNote の第3引数 cap。球速は高校以上で170まで', () => {
  assert.equal(V.rank(100.99), 'S');
  assert.equal(V.rank(101), 'SS');
  assert.equal(V.rank(119.5), 'SS');
  assert.equal(V.overallRank({ contact: 101, power: 101, speed: 101, arm: 101, defense: 101, eye: 101 }), 'SS');
  assert.equal(V.overallRank({ contact: 120, power: 100, speed: 90, arm: 90, defense: 100, eye: 100 }), 'S', '総合100は S');
  assert.equal(V.gainNote('capped', 'normal', E.statCapOf(batter({}, ['power']), 'power', 'normal')), '能力の上限 120 に届いた');
  assert.equal(V.gainNote('capped', 'normal'), '能力の上限 100 に届いた');
  assert.equal(V.gainNote('capped', 'easy'), '能力の上限 100 に届いた', 'T-1405：接待も100');
  assert.equal(V.gainNote('capped', 'veryEasy'), '能力の上限 100 に届いた');
  assert.equal(V.velocityKmh(120, 'high'), 170);
  assert.equal(V.velocityKmh(120, 'workUniv'), 170);
  assert.equal(V.velocityKmh(100, 'high'), 160, '100以下の表示は変わらない');
  assert.equal(V.velocityKmh(120, 'junior'), 140, '中学の上限は今のまま');
  assert.equal(V.velocityKmh(120, 'elementary'), 115);
});

test('チームメイトの評価：101以上で SS、ボーナスは SS の値（M16：+6%。M14 では S と同じ）。保存した evalRank に SS が入る', () => {
  const sp = makeSaved(C, { id: 'pss000001', statValue: 95 });
  sp.potentialAdjust = 8;
  sp.mode = 'normal';
  const e = E.teammateEval(sp);
  assert.equal(e.rank, 'SS');
  assert.equal(e.bonus, C.teammates.bonusByRank.SS);
  assert.equal(e.bonus, 0.06);
  const st = E.newGame({ seed: 1, now: 0 }).state;
  let s = E.step(st, { type: 'chooseMode', mode: 'normal' }).state;
  s = E.step(s, { type: 'createPlayer', name: 'テスト', position: 'short' }).state;
  s = E.step(s, { type: 'chooseTeammates', teammates: [sp] }).state;
  assert.equal(s.teammates[0].eval.rank, 'SS');
});

// ---------------------------------------------------------------------------
// 保存（SavedPlayer の v: 2）
// ---------------------------------------------------------------------------

// 入団して終わった state（seed から探す）
function joinedState(startSeed, config) {
  for (let seed = startSeed; seed < startSeed + 200; seed++) {
    const { state } = playAll(seed, 'normal', 0.09, config);
    if (state.ending.type === 'joined') return state;
  }
  throw new Error('入団で終わる seed がない');
}

test('toSavedPlayer：100以下の選手は v: 1、丸めたあとに100を超える能力か総合がある選手だけ v: 2（形は同じ）', () => {
  const st = joinedState(700, NO_BREAK); // 突破しない選手（100以下）
  const v1 = E.toSavedPlayer(st);
  assert.equal(v1.v, 1);
  const s2 = json(st);
  s2.player.stats[C.player.stats[s2.player.kind][0]] = 100.004; // 丸めると100
  assert.equal(E.toSavedPlayer(s2).v, 1, '丸めて100なら v: 1');
  s2.player.stats[C.player.stats[s2.player.kind][0]] = 100.005; // 丸めると100.01
  const sp2 = E.toSavedPlayer(s2);
  assert.equal(sp2.v, 2);
  deq(Object.keys(sp2), Object.keys(v1), 'キーは同じ');
  assert.equal(core.save.savedVersionOf({ a: 50 }, 100.01, C), 2, '総合が100を超えても v: 2');
  assert.equal(core.save.savedVersionOf({ a: 100 }, 100, C), 1);
});

test('parse・addPlayer・replacePlayer：v1 は0〜100、v2 は0〜120で読む。v1 の範囲外は捨て、v2 は120まで読む。混ざった Store の往復', () => {
  const v1 = makeSaved(C, { id: 'pv1000001' });
  const v2 = makeSaved(C, { id: 'pv2000001' });
  v2.v = 2;
  v2.stats.power = 120;
  v2.stats.contact = 108.25;
  v2.overall = 80.5;
  const v2low = Object.assign(makeSaved(C, { id: 'pv2000002' }), { v: 2 }); // v: 2 で100以下も読める
  const v1over = makeSaved(C, { id: 'pv1000002' });
  v1over.stats.power = 100.01;
  const v2over = makeSaved(C, { id: 'pv2000003' });
  v2over.v = 2;
  v2over.stats.power = 120.01;
  const v2ovr = Object.assign(makeSaved(C, { id: 'pv2000004' }), { v: 2, overall: 120.5 });
  const text = JSON.stringify({ v: 1, players: [v1, v2, v1over, v2low, v2over, v2ovr] });
  const r = S.parse(text);
  assert.equal(r.ok, true);
  assert.equal(r.dropped, 3);
  deq(r.store.players.map((p) => [p.id, p.v]), [['pv1000001', 1], ['pv2000001', 2], ['pv2000002', 2]]);
  deq(r.store.players[1], v2, 'v2 はそのまま読む');
  // 往復（parse → serialize → parse）で同じ
  const again = S.parse(S.serialize(r.store));
  deq(again.store, r.store);
  assert.equal(S.serialize(again.store), S.serialize(r.store));
  // addPlayer・replacePlayer
  let store = S.emptyStore();
  store = S.addPlayer(store, v1).store;
  store = S.addPlayer(store, v2).store;
  deq(store.players.map((p) => p.v), [1, 2]);
  assert.equal(codeOf(() => S.addPlayer(store, v1over)), 'BAD_PLAYER');
  assert.equal(codeOf(() => S.addPlayer(store, v2over)), 'BAD_PLAYER');
  assert.equal(codeOf(() => S.addPlayer(store, Object.assign({}, v2, { id: 'pv2000009', v: 3 }))), 'BAD_PLAYER');
  const rep = S.replacePlayer(store, 'pv1000001', Object.assign({}, v2, { id: 'pv2000010' }));
  deq(rep.store.players.map((p) => p.id), ['pv2000001', 'pv2000010']);
  assert.equal(codeOf(() => S.replacePlayer(store, 'pv1000001', v2over)), 'BAD_PLAYER');
  assert.equal(store.v, 1, 'Store の版は1のまま');
});

test('通しプレイで突破した選手は v: 2 で保存され、parse で読める（保存データの往復）', () => {
  let saved = 0;
  for (let seed = 1; seed <= 400 && saved < 3; seed++) {
    const { state } = playAll(60000 + seed, 'normal', 0.15, ANY_TIER);
    if (state.ending.type !== 'joined') continue;
    const sp = E.toSavedPlayer(state);
    const over = Object.values(sp.stats).some((v) => v > 100) || sp.overall > 100;
    assert.equal(sp.v, over ? 2 : 1);
    if (!over) continue;
    saved++;
    const store = S.addPlayer(S.emptyStore(), sp).store;
    const r = S.parse(S.serialize(store));
    assert.equal(r.dropped, 0);
    deq(r.store.players[0], sp);
    // チームメイトとして連れていける
    assert.ok(['SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].includes(E.teammateEval(sp).rank));
  }
  assert.ok(saved >= 1, '100を超えた選手を保存した回 ' + saved);
});

// ---------------------------------------------------------------------------
// sim：突破の集計と M14 の目標
// ---------------------------------------------------------------------------

test('judge.X4・X5：範囲の両端を含む（D-152 (2)）', () => {
  const J = Dopa.sim.judge;
  deq(J.X4({ normal: 90, easy: 87, veryEasy: 84 }).pass, { easy: true, veryEasy: true });
  deq(J.X4({ normal: 90, easy: 85, veryEasy: 82 }).pass, { easy: true, veryEasy: true });
  deq(J.X4({ normal: 90, easy: 87.01, veryEasy: 81.99 }).pass, { easy: false, veryEasy: false });
  deq(J.X4({ normal: 90, easy: 84.99, veryEasy: 84.01 }).pass, { easy: false, veryEasy: false });
  const x = J.X4({ normal: 90, easy: 86, veryEasy: 83 });
  assert.equal(x.value.easy, 4);
  assert.equal(x.value.veryEasy, 7);
  assert.equal(J.X5(0.005).pass, true);
  // M16（T-1601、D-189）：上限は 4%（M14・M15 は 3%）
  assert.equal(J.X5(0.03).pass, true);
  assert.equal(J.X5(0.04).pass, true);
  assert.equal(J.X5(0.0049).pass, false);
  assert.equal(J.X5(0.0401).pass, false);
  assert.equal(J.X5(null).pass, false);
});

test('sim：SimReport.extra.breakthrough（通常は enabled、接待・超接待と参照モードは突破0）。m14Goals の items', () => {
  const run = (mode, bonus, config) => Dopa.sim.run({ n: 300, seed: 41000, mode, teammateBonus: bonus }, config);
  const n = run('normal', 0.15, ANY_TIER);
  const bt = n.extra.breakthrough;
  assert.equal(bt.enabled, true);
  assert.ok(bt.count > 0, '段の条件をなくすと突破する');
  assert.equal(bt.rate, bt.count / n.n);
  assert.equal(bt.byCount.reduce((a, b) => a + b, 0), n.n);
  assert.equal(bt.byCount[0], n.n - bt.count);
  assert.ok(bt.genius >= 0 && bt.genius <= 1 && bt.both <= bt.genius && bt.both <= bt.eliteYear1);
  assert.ok(bt.stats >= 1);
  for (const mode of ['easy', 'veryEasy']) {
    const r = run(mode, 0.15, ANY_TIER).extra.breakthrough;
    assert.equal(r.enabled, false);
    assert.equal(r.count, 0);
    assert.equal(r.genius, null);
  }
  const ref = run('normal', 0.15, Dopa.createConfig(Dopa.configPatches.reference)).extra.breakthrough;
  assert.equal(ref.enabled, false);
  assert.equal(ref.count, 0);
  // m14Goals：概要の行から X4a・X4b・X5
  const rows = [run('normal', 0.09, C), run('easy', 0.09, C), run('veryEasy', 0.09, C)];
  const g = Dopa.core.sim.m14Goals(rows, C);
  deq(g.items.map((x) => x.id), ['X4a', 'X4b', 'X5']);
  assert.equal(g.items[0].result.value.gap, rows[0].finalOverall.p99 - rows[1].finalOverall.p99);
  assert.equal(g.items[1].result.value.gap, rows[0].finalOverall.p99 - rows[2].finalOverall.p99);
  assert.equal(g.items[2].result.value, rows[0].extra.breakthrough.rate);
  assert.equal(g.pass, g.items.every((x) => x.result.pass));
  assert.match(g.items[0].label, /通常 − 接待 が3〜5/);
  assert.match(g.items[2].label, /0\.5%〜4%/); // M16（T-1601、D-189）：上限は 4%
  assert.throws(() => Dopa.core.sim.m14Goals(rows.slice(0, 2), C), /M14 の目標の判定に要る行/);
});
