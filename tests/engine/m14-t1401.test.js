'use strict';
// T-1401（M14 の X1〜X3 のエンジン。数値を変えない。D-147・D-150・D-153。docs/api.md 18節）
// - X1：save.maxPlayers 100、recommendTeammates を結果を変えずに速くする（M13 の全部を調べる実装と照らし合わせる）
// - X2：Dopa.save.isFull・replacePlayer、Dopa.fixtures.forScreen('rosterFull')
// - X3：core.rng.fork、行動 reroll、pending の rerollsLeft・rerollsMax、setup.draws・setup.rerolls、イベント playerRerolled。
//   戻る（back）は draws・rerolls を持ち越し、回数は戻らない（PO の変更 2026-12-13。D-150 (4) を上書き。企画書 X3）
// - sim：参考の「4回引いていちばんよいもの」（D-150 (6)）。不変条件は引き直さない選手のまま
// M16（T-1601、Q1・D-183）：引き直しの上限は null（上限なし）になった。このファイルの X3 の「3回まで」の決まりは、M15 の値
// （player.reroll.max 3）の config（下の C）で確かめる。上限なしの決まりは m16-t1601.test.js
// 引き直さない選手で乱数の並びと state が M14 の前と同じことは、M12・M13 の rng の要約のテスト（m12.test.js、
// m13-t1306.test.js。helpers/rng-digest.js で M14 の項目を除く）で確かめる
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { stripM14State } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.createConfig({ player: { reroll: { max: 3 } } });
// newGame・step は上の C（引き直しは3回まで）で回す。recommendTeammates はそのまま（引数の config か既定）
const E = {
  newGame: (opts) => Dopa.engine.newGame(opts, C),
  step: (state, action) => Dopa.engine.step(state, action, C),
  recommendTeammates: Dopa.engine.recommendTeammates,
};
const core = Dopa.core;
const deq = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m);

function codeOf(fn) {
  try {
    fn();
  } catch (e) {
    return e.code;
  }
  return null;
}

// 抽選の結果（phase: 'teammates'）まで進めた state
function toTeammates(seed, opts) {
  const o = Object.assign({ mode: 'normal', name: 'ドパ太郎', position: 'short' }, opts || {});
  let s = E.newGame({ seed, now: 0 }).state;
  s = E.step(s, { type: 'chooseMode', mode: o.mode }).state;
  return E.step(s, { type: 'createPlayer', name: o.name, position: o.position });
}

function rerollTimes(state, n) {
  let r = { state, events: [] };
  for (let i = 0; i < n; i++) r = E.step(r.state, { type: 'reroll' });
  return r;
}

// 結果まで autoAction（smart）で進めた state
function playToEnd(state) {
  let s = state;
  for (let i = 0; i < 500 && s.phase !== 'result'; i++) s = E.step(s, Dopa.sim.autoAction(s, { policy: 'smart' })).state;
  assert.equal(s.phase, 'result');
  return s;
}

// ---------------------------------------------------------------------------
// config と企画書
// ---------------------------------------------------------------------------

test('X1・X3：config の save.maxPlayers は100、player.reroll.max は3（企画書 X1・X3。M16 の Q1 から既定は null＝上限なし）', () => {
  assert.equal(C.save.maxPlayers, 100);
  assert.equal(C.player.reroll.max, 3);
  assert.equal(Dopa.config.player.reroll.max, null);
  assert.equal(Dopa.createConfig(Dopa.configPatches.reference).player.reroll.max, 3);
  assert.equal(C.sim.rerollBest.mode, 'normal');
  assert.equal(C.sim.rerollBest.bonus, 0.09);
  deq(C.sim.rerollBest.counts, [10, 50]);
  assert.ok(C.sim.cli.stage2.nRerollBest > 0);
});

// ---------------------------------------------------------------------------
// core.rng.fork
// ---------------------------------------------------------------------------

test('X3：core.rng.fork(r, 0) は r の写し（別のオブジェクト、同じ値）', () => {
  const r = core.rng.create(123);
  const f = core.rng.fork(r, 0);
  deq(f, r);
  assert.notEqual(f, r);
});

test('X3：core.rng.fork は純粋。番号1以上は元と違う列で、番号ごとに違う。同じ入力なら同じ列', () => {
  const r = core.rng.create(77);
  const before = JSON.stringify(r);
  const seen = new Set([JSON.stringify(r)]);
  const firstDraws = new Set([core.rng.stream(r).u32()]);
  for (let n = 1; n <= 20; n++) {
    const f = core.rng.fork(r, n);
    assert.ok(core.rng.isState(f));
    deq(core.rng.fork(r, n), f, '同じ r と n なら同じ');
    assert.ok(!seen.has(JSON.stringify(f)), '番号 ' + n + ' の列がほかと重なった');
    seen.add(JSON.stringify(f));
    firstDraws.add(core.rng.stream(f).u32());
  }
  assert.equal(JSON.stringify(r), before, '元の状態は変えない');
  assert.equal(firstDraws.size, 21, '最初に引く数も番号ごとに違う');
  // 元が違えば同じ番号でも違う列
  assert.notDeepEqual(core.rng.fork(core.rng.create(78), 1), core.rng.fork(r, 1));
});

test('X3：core.rng.fork は壊れた状態・負や小数の番号を拒む。公開の Dopa.engine にはない', () => {
  const r = core.rng.create(1);
  assert.throws(() => core.rng.fork({ a: 0, b: 0, c: 0, d: 0 }, 1));
  assert.throws(() => core.rng.fork(r, -1));
  assert.throws(() => core.rng.fork(r, 1.5));
  assert.throws(() => core.rng.fork(r, '1'));
  assert.equal('fork' in Dopa.engine, false);
});

// ---------------------------------------------------------------------------
// state と pending
// ---------------------------------------------------------------------------

test('X3：newGame の setup.draws・setup.rerolls は0。抽選の結果の pending に rerollsLeft 3・rerollsMax 3', () => {
  const s0 = E.newGame({ seed: 3 }).state;
  assert.equal(s0.setup.draws, 0);
  assert.equal(s0.setup.rerolls, 0);
  const r = toTeammates(3);
  deq(r.state.pending, { type: 'chooseTeammates', max: C.teammates.maxCount, canBack: true, rerollsLeft: 3, rerollsMax: 3, rerolls: 0, canReroll: true });
  assert.equal(r.state.setup.draws, 0);
  assert.equal(r.state.setup.rerolls, 0);
});

test('X3：引き直さないとき createPlayer は M14 の前と同じ（core.player.create に state.rng をそのまま渡した選手と乱数）', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let s = E.newGame({ seed, now: 0 }).state;
    s = E.step(s, { type: 'chooseMode', mode: ['normal', 'easy', 'veryEasy'][seed % 3] }).state;
    const position = Object.keys(C.player.positions)[seed % 7];
    const direct = core.player.create({ name: 'ドパ', position, mode: s.mode, id: s.setup.playerId }, s.rng, C);
    const r = E.step(s, { type: 'createPlayer', name: 'ドパ', position });
    deq(r.state.player, direct.player);
    deq(r.state.rng, direct.rng);
    deq(r.events, direct.events);
  }
});

// ---------------------------------------------------------------------------
// reroll
// ---------------------------------------------------------------------------

test('X3：reroll の events は playerRerolled → playerCreated →（天才型なら）geniusRevealed → abilityGained…', () => {
  let checkedGenius = false;
  for (let seed = 1; seed <= 400; seed++) {
    const a = toTeammates(seed);
    const r = E.step(a.state, { type: 'reroll' });
    deq(r.events[0], { type: 'playerRerolled', reroll: 1, left: 2, draw: 1 });
    assert.equal(r.events[1].type, 'playerCreated');
    deq(r.events[1].player, r.state.player);
    const rest = r.events.slice(2);
    const p = r.state.player;
    const expectTypes = (p.genius ? ['geniusRevealed'] : []).concat(p.abilities.map(() => 'abilityGained'));
    deq(rest.map((e) => e.type), expectTypes);
    if (p.genius) {
      deq(rest[0], { type: 'geniusRevealed', mode: 'normal', initialBonus: C.genius.normal.initialBonus });
      checkedGenius = true;
    }
    p.abilities.forEach((ab, i) => deq(rest[(p.genius ? 1 : 0) + i], { type: 'abilityGained', ability: ab, source: 'start', from: null }));
    if (checkedGenius && seed >= 20) break;
  }
  assert.ok(checkedGenius, '天才型の引き直しの events も確かめた');
});

test('X3：reroll は名前・守備位置・モード・選手IDを変えず、抽選（初期能力など）だけを変える。setup.prev は変えない', () => {
  let changed = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const a = toTeammates(seed, { mode: 'easy', name: '球野ひかる', position: seed % 2 ? 'pitcher' : 'catcher' });
    const r = E.step(a.state, { type: 'reroll' });
    const p0 = a.state.player;
    const p1 = r.state.player;
    for (const k of ['id', 'name', 'kind', 'position']) assert.equal(p1[k], p0[k], k);
    assert.equal(r.state.mode, 'easy');
    assert.equal(p1.id, a.state.setup.playerId);
    deq(r.state.setup.prev, a.state.setup.prev);
    assert.equal(p1.growthTypeRevealed, false);
    deq(p1.stats, p1.initialStats);
    if (JSON.stringify(p1.initialStats) !== JSON.stringify(p0.initialStats)) changed++;
    assert.equal(r.state.setup.draws, 1);
    assert.equal(r.state.setup.rerolls, 1);
    assert.equal(r.state.pending.rerollsLeft, 2);
    assert.equal(r.state.phase, 'teammates');
  }
  assert.ok(changed >= 28, '引き直すとほとんどの選手の初期能力が変わる（' + changed + '/30）');
});

test('X3：reroll の抽選は core.rng.fork(選手を作る前の乱数, 番号) の列で core.player.create を回したもの', () => {
  const a = toTeammates(9, { position: 'pitcher' });
  const base = a.state.setup.prev;
  let r = a;
  for (let k = 1; k <= 3; k++) {
    r = E.step(r.state, { type: 'reroll' });
    const direct = core.player.create({ name: 'ドパ太郎', position: 'pitcher', mode: 'normal', id: base.setup.playerId }, core.rng.fork(base.rng, k), C);
    deq(r.state.player, direct.player);
    deq(r.state.rng, direct.rng);
    deq(r.events.slice(1), direct.events);
    deq(r.events[0], { type: 'playerRerolled', reroll: k, left: 3 - k, draw: k });
  }
});

test('X3：同じシード・同じ引き直しの回数なら、同じ抽選とその後の同じゲーム。回数が違えばふつうは違うゲーム', () => {
  for (let seed = 101; seed <= 104; seed++) {
    const ends = [];
    for (let k = 0; k <= 3; k++) {
      const a = playToEnd(rerollTimes(toTeammates(seed).state, k).state);
      const b = playToEnd(rerollTimes(toTeammates(seed).state, k).state);
      deq(a, b, 'seed ' + seed + '・' + k + '回');
      ends.push(JSON.stringify(stripM14State(JSON.parse(JSON.stringify(a)))));
    }
    assert.equal(new Set(ends).size, 4, 'seed ' + seed + '：引き直しの回数ごとに違うゲーム');
  }
});

test('X3：0回なら M14 の前と同じゲーム（setup.draws・setup.rerolls・pending の追加を除けば、引き直しのない道と同じ）', () => {
  // 引き直しの行動を送らない道は、rng の要約のテストで M14 の前と同じことを確かめている。ここでは
  // 0回の引き直し（＝送らない）と、1回引き直したあと別の state から始めた道が混ざらないことを確かめる
  const a = toTeammates(55);
  const end0 = playToEnd(a.state);
  const end1 = playToEnd(E.step(a.state, { type: 'reroll' }).state);
  assert.equal(end0.setup.draws, 0);
  assert.equal(end1.setup.draws, 1);
  assert.notEqual(JSON.stringify(end0.player), JSON.stringify(end1.player));
});

test('X3：3回引き直すと rerollsLeft 0。4回目は BAD_PHASE（元の state は変わらない）', () => {
  const r = rerollTimes(toTeammates(12).state, 3);
  deq(r.state.pending, { type: 'chooseTeammates', max: 3, canBack: true, rerollsLeft: 0, rerollsMax: 3, rerolls: 3, canReroll: false });
  assert.equal(r.events[0].left, 0);
  assert.equal(r.events[0].reroll, 3);
  const before = JSON.stringify(r.state);
  assert.equal(codeOf(() => E.step(r.state, { type: 'reroll' })), 'BAD_PHASE');
  assert.equal(JSON.stringify(r.state), before);
  // そのあともチームメイトを選んで進める
  const go = E.step(r.state, { type: 'chooseTeammates', teammates: [] });
  assert.equal(go.state.phase, 'spin');
});

test('X3：reroll は抽選の結果（teammates）でだけ受け付ける。ほかの局面は BAD_PHASE', () => {
  const s0 = E.newGame({ seed: 4 }).state;
  assert.equal(codeOf(() => E.step(s0, { type: 'reroll' })), 'BAD_PHASE');
  const s1 = E.step(s0, { type: 'chooseMode', mode: 'normal' }).state;
  assert.equal(codeOf(() => E.step(s1, { type: 'reroll' })), 'BAD_PHASE');
  const s2 = E.step(s1, { type: 'createPlayer', name: 'ドパ', position: 'first' }).state;
  const s3 = E.step(s2, { type: 'chooseTeammates', teammates: [] }).state;
  assert.equal(s3.phase, 'spin');
  assert.equal(codeOf(() => E.step(s3, { type: 'reroll' })), 'BAD_PHASE');
  const end = playToEnd(s3);
  assert.equal(codeOf(() => E.step(end, { type: 'reroll' })), 'BAD_PHASE');
});

test('X3：戻る先のない teammates の state では reroll は BAD_PHASE。M16：受け付けは pending の値でなく config と setup.rerolls で決める', () => {
  const a = toTeammates(6).state;
  // M16（T-1601、D-183 (3)）：rerollsLeft・rerollsMax・rerolls・canReroll のない古い pending でも、config と setup.rerolls から
  // 引き直せるかを決める（M15 までは pending.rerollsLeft で決めていた）
  const old = JSON.parse(JSON.stringify(a));
  for (const k of ['rerollsLeft', 'rerollsMax', 'rerolls', 'canReroll']) delete old.pending[k];
  deq(E.step(old, { type: 'reroll' }), E.step(a, { type: 'reroll' }));
  const used = JSON.parse(JSON.stringify(old));
  used.setup.rerolls = 3;
  assert.equal(codeOf(() => E.step(used, { type: 'reroll' })), 'BAD_PHASE');
  const noPrev = JSON.parse(JSON.stringify(a));
  noPrev.setup.prev = null;
  assert.equal(codeOf(() => E.step(noPrev, { type: 'reroll' })), 'BAD_PHASE');
});

test('X3：setup.draws・setup.rerolls のない古い state も読める（0と読む）', () => {
  let s = E.newGame({ seed: 21, now: 0 }).state;
  s = E.step(s, { type: 'chooseMode', mode: 'normal' }).state;
  const old = JSON.parse(JSON.stringify(s));
  delete old.setup.draws;
  delete old.setup.rerolls;
  const a = E.step(old, { type: 'createPlayer', name: 'ドパ', position: 'third' });
  const b = E.step(s, { type: 'createPlayer', name: 'ドパ', position: 'third' });
  deq(a.state.player, b.state.player);
  assert.equal(a.state.pending.rerollsLeft, 3);
  const ra = E.step(a.state, { type: 'reroll' });
  const rb = E.step(b.state, { type: 'reroll' });
  deq(ra.state.player, rb.state.player);
  assert.equal(ra.state.setup.draws, 1);
  assert.equal(ra.state.setup.rerolls, 1);
  // 戻っても壊れない
  const back = E.step(a.state, { type: 'back' });
  assert.equal(back.state.phase, 'create');
  assert.equal('draws' in back.state.setup, false);
});

test('X3：抽選の確率は1回ごとに今までと同じ（番号0〜3のそれぞれで天才型の割合・初期能力の平均）', () => {
  const N = 4000;
  const base = C.genius.normal.prob;
  for (let k = 0; k <= C.player.reroll.max; k++) {
    let genius = 0;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < N; i++) {
      const rng = core.rng.create(500000 + i);
      const p = core.player.create({ name: 'ドパ', position: 'outfield', mode: 'normal', id: 'ptest' }, core.rng.fork(rng, k), C).player;
      if (p.genius) genius++;
      for (const st of C.player.stats.batter) {
        if (!p.genius && !C.player.positions.outfield.bonusStats.includes(st)) {
          sum += p.initialStats[st];
          count++;
        }
      }
    }
    const rate = genius / N;
    // 2% ± 約4.5σ（σ = √(0.02 × 0.98 / 4000) ≒ 0.0022）
    assert.ok(Math.abs(rate - base) < 0.01, '番号 ' + k + ' の天才型の割合 ' + rate);
    const mean = sum / count;
    const mid = (C.player.initialStatMin + C.player.initialStatMax) / 2;
    assert.ok(Math.abs(mean - mid) < 0.3, '番号 ' + k + ' の初期能力の平均 ' + mean);
  }
});

// ---------------------------------------------------------------------------
// 戻る（PO の変更 2026-12-13：draws・rerolls を持ち越す。回数は戻らない）
// ---------------------------------------------------------------------------

test('X3（PO の変更）：引き直してから戻ると、draws・rerolls は戻る前の値のまま（回数は3に戻らない）', () => {
  const r2 = rerollTimes(toTeammates(31).state, 2);
  const back = E.step(r2.state, { type: 'back' });
  deq(back.events, [{ type: 'wentBack', from: 'teammates', to: 'create' }]);
  assert.equal(back.state.phase, 'create');
  assert.equal(back.state.setup.draws, 2);
  assert.equal(back.state.setup.rerolls, 2);
  // 戻った先のほかの値は、選手を作る前の state（setup.prev）のまま
  const expect = JSON.parse(JSON.stringify(r2.state.setup.prev));
  expect.setup.draws = 2;
  expect.setup.rerolls = 2;
  assert.equal(JSON.stringify(back.state), JSON.stringify(expect));
  // 同じ入力で作り直すと、戻る前と同じ選手（D-071・M8。番号は進まない）
  const again = E.step(back.state, { type: 'createPlayer', name: 'ドパ太郎', position: 'short' });
  deq(again.state.player, r2.state.player);
  deq(again.state.rng, r2.state.rng);
  assert.equal(again.state.setup.draws, 2);
  assert.equal(again.state.pending.rerollsLeft, 1);
  // 残りは1回だけ
  const last = E.step(again.state, { type: 'reroll' });
  assert.equal(last.state.pending.rerollsLeft, 0);
  deq(last.events[0], { type: 'playerRerolled', reroll: 3, left: 0, draw: 3 });
  assert.equal(codeOf(() => E.step(last.state, { type: 'reroll' })), 'BAD_PHASE');
});

test('X3（PO の変更）：戻って守備位置や名前を変えると、今の番号の列で抽選する（新しい番号にはならない）', () => {
  const r1 = rerollTimes(toTeammates(32).state, 1);
  const back = E.step(r1.state, { type: 'back' });
  const other = E.step(back.state, { type: 'createPlayer', name: '別の名前', position: 'pitcher' });
  const base = back.state;
  const direct = core.player.create({ name: '別の名前', position: 'pitcher', mode: 'normal', id: base.setup.playerId }, core.rng.fork(base.rng, 1), C);
  deq(other.state.player, direct.player);
  assert.equal(other.state.setup.draws, 1);
  assert.equal(other.state.pending.rerollsLeft, 2);
  // 名前だけ変えたら能力は同じ（名前は乱数に入らない）
  const renamed = E.step(back.state, { type: 'createPlayer', name: '球野ひかる', position: 'short' });
  deq(renamed.state.player.initialStats, r1.state.player.initialStats);
  assert.equal(renamed.state.player.name, '球野ひかる');
});

test('X3（PO の変更）：モードの画面まで戻ってから進み直しても draws・rerolls を持ち越す', () => {
  const r3 = rerollTimes(toTeammates(33).state, 3);
  const b1 = E.step(r3.state, { type: 'back' });
  const b2 = E.step(b1.state, { type: 'back' });
  assert.equal(b2.state.phase, 'mode');
  assert.equal(b2.state.setup.draws, 3);
  assert.equal(b2.state.setup.rerolls, 3);
  const m = E.step(b2.state, { type: 'chooseMode', mode: 'normal' });
  assert.equal(m.state.setup.draws, 3);
  const c = E.step(m.state, { type: 'createPlayer', name: 'ドパ太郎', position: 'short' });
  deq(c.state.player, r3.state.player, '同じ入力なら同じ選手');
  assert.equal(c.state.pending.rerollsLeft, 0);
  assert.equal(codeOf(() => E.step(c.state, { type: 'reroll' })), 'BAD_PHASE');
  // 別のモードを選ぶと、同じ番号の列で別のモードの選手
  const easy = E.step(E.step(b2.state, { type: 'chooseMode', mode: 'veryEasy' }).state, { type: 'createPlayer', name: 'ドパ太郎', position: 'short' });
  assert.equal(easy.state.mode, 'veryEasy');
  assert.equal(easy.state.setup.draws, 3);
});

test('X3：引き直さずに戻ると今までどおり（draws 0、最初に来たときの state と JSON で同じ）', () => {
  const a = toTeammates(34);
  const back = E.step(a.state, { type: 'back' });
  assert.equal(JSON.stringify(back.state), JSON.stringify(a.state.setup.prev));
});

// ---------------------------------------------------------------------------
// 見本（X2・X3）
// ---------------------------------------------------------------------------

test('X2：forScreen(\'rosterFull\')：入団で終わった state と、上限ちょうど（maxPlayers 人）の見本の名鑑。同じ seed なら同じ', () => {
  const f = Dopa.fixtures.forScreen('rosterFull', 1);
  assert.equal(f.state.phase, 'result');
  assert.ok(f.state.result, '入団で終わった state');
  assert.equal(f.state.ending.type, 'joined');
  assert.equal(f.players.length, C.save.maxPlayers);
  assert.equal(new Set(f.players.map((p) => p.id)).size, C.save.maxPlayers);
  for (const p of f.players) assert.ok(core.save.isValidPlayer(p, C));
  const store = { v: C.save.storeVersion, players: f.players };
  assert.equal(Dopa.save.isFull(store), true);
  // result の見本と同じ state
  deq(f.state, Dopa.fixtures.forScreen('result', 1).state);
  deq(Dopa.fixtures.forScreen('rosterFull', 1), f);
});

test('X3：引き直したあとの抽選の結果は forScreen(\'teammates\') の state に reroll を送って作れる', () => {
  // 見本は既定の config（M16：上限なし）
  const f = Dopa.fixtures.forScreen('teammates', 2);
  assert.equal(f.state.phase, 'teammates');
  assert.equal(f.state.pending.rerollsLeft, null);
  assert.equal(f.state.pending.canReroll, true);
  const r = Dopa.engine.step(f.state, { type: 'reroll' });
  assert.equal(r.events[0].type, 'playerRerolled');
  assert.equal(r.state.pending.rerollsLeft, null);
  assert.equal(r.state.pending.rerolls, 1);
  // M15 の値（3回まで）の config なら残り2回
  assert.equal(E.step(f.state, { type: 'reroll' }).state.pending.rerollsLeft, 2);
});

// ---------------------------------------------------------------------------
// 保存（X2）
// ---------------------------------------------------------------------------

const SAMPLE = Dopa.fixtures.samplePlayers(3, 6);
function savedAs(id, i) {
  return Object.assign(JSON.parse(JSON.stringify(SAMPLE[i % SAMPLE.length])), { id });
}
function storeOf(n) {
  return { v: C.save.storeVersion, players: Array.from({ length: n }, (_, i) => savedAs('pm' + i, i)) };
}

test('X2：Dopa.save.isFull は選手の数が maxPlayers 以上で true（config を渡せる。壊れた Store は0人）', () => {
  assert.equal(Dopa.save.isFull(storeOf(0)), false);
  assert.equal(Dopa.save.isFull(storeOf(99)), false);
  assert.equal(Dopa.save.isFull(storeOf(100)), true);
  assert.equal(Dopa.save.isFull(storeOf(101)), true);
  assert.equal(Dopa.save.isFull(null), false);
  assert.equal(Dopa.save.isFull({}), false);
  const c3 = Dopa.createConfig({ save: { maxPlayers: 3 } });
  assert.equal(Dopa.save.isFull(storeOf(2), c3), false);
  assert.equal(Dopa.save.isFull(storeOf(3), c3), true);
});

test('X2：Dopa.save.replacePlayer は removeId の選手を消して player を末尾に足す（元の Store は変えない）', () => {
  const store = storeOf(100);
  const before = JSON.stringify(store);
  const fresh = savedAs('pnew', 2);
  const r = Dopa.save.replacePlayer(store, 'pm10', fresh);
  assert.equal(JSON.stringify(store), before);
  assert.equal(r.store.v, C.save.storeVersion);
  assert.equal(r.store.players.length, 100);
  assert.equal(r.store.players[99].id, 'pnew');
  assert.equal(r.store.players.some((p) => p.id === 'pm10'), false);
  deq(r.removed, store.players[10]);
  deq(r.store.players.slice(0, 10), store.players.slice(0, 10));
  deq(r.store.players.slice(10, 99), store.players.slice(11));
  deq(r.store.players[99], core.save.normalizePlayer(fresh, C));
  // 往復できる
  deq(Dopa.save.parse(Dopa.save.serialize(r.store)).store, r.store);
  // 消す選手と同じ id の選手で入れ替えてもよい（末尾に移る）
  const same = Dopa.save.replacePlayer(store, 'pm0', savedAs('pm0', 4));
  assert.equal(same.store.players.length, 100);
  assert.equal(same.store.players[99].id, 'pm0');
  assert.equal(same.store.players[0].id, 'pm1');
});

test('X2：replacePlayer のエラー：形が正しくない BAD_PLAYER、removeId がない NOT_FOUND、すでにいる id BAD_PLAYER', () => {
  const store = storeOf(5);
  const bad = savedAs('pbad', 0);
  delete bad.overall;
  assert.equal(codeOf(() => Dopa.save.replacePlayer(store, 'pm1', bad)), 'BAD_PLAYER');
  assert.equal(codeOf(() => Dopa.save.replacePlayer(store, 'pm1', null)), 'BAD_PLAYER');
  assert.equal(codeOf(() => Dopa.save.replacePlayer(store, 'pnone', savedAs('pnew', 0))), 'NOT_FOUND');
  assert.equal(codeOf(() => Dopa.save.replacePlayer(store, 'pm1', savedAs('pm2', 0))), 'BAD_PLAYER');
  assert.equal(codeOf(() => Dopa.save.replacePlayer(null, 'pm1', savedAs('pnew', 0))), 'NOT_FOUND');
});

test('X2：前の版で上限を超えて残っている名鑑も isFull で true。replacePlayer は人数を変えない（消さない）', () => {
  const over = storeOf(103);
  assert.equal(Dopa.save.isFull(over), true);
  const r = Dopa.save.replacePlayer(over, 'pm0', savedAs('pnew', 1));
  assert.equal(r.store.players.length, 103);
  // addPlayer は今までどおり上限を超えても足す
  const add = Dopa.save.addPlayer(storeOf(100), savedAs('pnew', 1));
  assert.equal(add.store.players.length, 101);
  assert.equal(add.overLimit, true);
  assert.equal(add.excess, 1);
});

// ---------------------------------------------------------------------------
// おすすめ（X1）：M13 の全部を調べる実装と同じ結果
// ---------------------------------------------------------------------------

// M13（T-1302）の recommend をそのまま写したもの（照らし合わせの基準。配列を作りながら全部の組み合わせを調べる）
function recommendM13(player, savedPlayers, max, config) {
  if (max !== null && typeof max === 'object' && !Array.isArray(max) && config === undefined) {
    config = max;
    max = undefined;
  }
  const T = core.teammates;
  const Cf = config || C;
  const TIE_EPS = 1e-9;
  const descByValue = (a, b) => {
    const d = b - a;
    if (Math.abs(d) < TIE_EPS) return 0;
    return d;
  };
  const compareIndexLists = (a, b) => {
    const n = Math.min(a.length, b.length);
    for (let k = 0; k < n; k++) if (a[k] !== b[k]) return a[k] - b[k];
    return a.length - b.length;
  };
  const betterCombo = (x, y) => {
    const byTotal = descByValue(x.total, y.total);
    if (byTotal !== 0) return byTotal < 0;
    if (x.inheritCount !== y.inheritCount) return x.inheritCount > y.inheritCount;
    const byEval = descByValue(x.evalSum, y.evalSum);
    if (byEval !== 0) return byEval < 0;
    return compareIndexLists(x.idx, y.idx) < 0;
  };
  const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
  const limit = Cf.teammates.maxCount;
  const count = isFiniteNumber(max) ? Math.max(0, Math.min(limit, Math.floor(max))) : limit;
  const seen = new Set();
  const pool = [];
  for (const s of Array.isArray(savedPlayers) ? savedPlayers : []) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    pool.push(s);
  }
  const sorted = T.sortFor(player, pool, Cf);
  const info = sorted.map((s) => ({
    id: s.id,
    bonus: T.matchOf(player, s, Cf).bonus,
    inherit: T.inheritEffectOf(player, s, Cf),
    score: T.evalOf(s, Cf).score,
  }));
  const make = (idx) => ({
    idx,
    total: T.capTotal(idx.map((k) => info[k].bonus), Cf),
    inheritCount: idx.reduce((a, k) => a + info[k].inherit, 0),
    evalSum: idx.reduce((a, k) => a + info[k].score, 0),
  });
  let best = make([]);
  const n = info.length;
  const walk = (start, idx) => {
    for (let k = start; k < n; k++) {
      const next = idx.concat(k);
      const cand = make(next);
      if (betterCombo(cand, best)) best = cand;
      if (next.length < count) walk(k + 1, next);
    }
  };
  if (count > 0) walk(0, []);
  return { ids: best.idx.map((k) => info[k].id), total: best.total, inheritCount: best.inheritCount, evalSum: best.evalSum };
}

// 2つの RecommendResult が同じ（vm の中のオブジェクトなので JSON で比べ、数は Object.is で小数まで同じか確かめる）
function sameResult(got, want, message) {
  deq(got, want, message);
  for (const k of ['total', 'inheritCount', 'evalSum']) assert.ok(Object.is(got[k], want[k]), message + '：' + k + ' ' + got[k] + ' / ' + want[k]);
}

// 名鑑の乱数（テスト専用。ゲームの乱数とは別）
function rosterRng(seed) {
  return core.rng.stream(core.rng.create(seed));
}

const POSITIONS = Object.keys(C.player.positions);
const MODES = Object.keys(C.modes);
const ABILITY_POOL = C.player.stats.batter
  .concat(C.player.stats.pitcher)
  .map((st) => core.abilities.talentId(st))
  .concat(Object.keys(C.abilities.rare), Object.keys(C.abilities.minus), ['unknown:x']);

// いろいろな守備位置・ランク・継承・モードの選手。coarse なら値を粗くして同じ値（引き分け）を多くする
function randomRoster(seed, size, coarse) {
  const r = rosterRng(seed);
  const out = [];
  for (let i = 0; i < size; i++) {
    const position = r.pick(POSITIONS);
    const abilities = [];
    const nAb = r.int(0, 4);
    for (let j = 0; j < nAb; j++) {
      const id = r.pick(ABILITY_POOL);
      if (!abilities.includes(id)) abilities.push(id);
    }
    const overall = coarse ? r.pick([45, 55, 65, 75, 85]) : r.int(2000, 10000) / 100;
    out.push({
      id: 'pr' + seed + '_' + (coarse && r.chance(0.1) && i > 0 ? i - 1 : i), // 同じ id もときどき
      name: 'テスト',
      kind: C.player.positions[position].kind,
      position,
      overall,
      potentialAdjust: coarse ? r.pick([0, 8, -3]) : r.int(-500, 800) / 100,
      mode: r.pick(MODES),
      abilities,
      createdAt: coarse && r.chance(0.3) ? undefined : r.int(1, 50),
    });
  }
  return out;
}

function randomSelf(seed) {
  const r = rosterRng(seed + 7);
  const position = r.pick(POSITIONS);
  const abilities = [];
  if (r.chance(0.5)) abilities.push({ id: r.pick(ABILITY_POOL.slice(0, 11)) });
  if (r.chance(0.3)) abilities.push({ id: r.pick(Object.keys(C.abilities.rare)) });
  return { kind: C.player.positions[position].kind, position, abilities: r.chance(0.2) ? undefined : abilities };
}

test('X1：recommendTeammates はランダムな名鑑（0〜40人、いろいろな守備位置・ランク・継承・引き分け）で M13 の全部を調べる実装と同じ結果', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const r = rosterRng(seed * 31);
    const size = r.int(0, 40);
    const coarse = seed % 2 === 0;
    const roster = randomRoster(seed, size, coarse);
    if (seed % 11 === 0) roster.push(null, 5, [], 'x'); // object でない要素は無視
    const self = randomSelf(seed);
    const max = seed % 5 === 0 ? r.int(0, 3) : seed % 7 === 0 ? 2.7 : undefined;
    const got = E.recommendTeammates(self, roster, max);
    const want = recommendM13(self, roster, max);
    sameResult(got, want, 'seed ' + seed + '（' + size + '人、max ' + max + '）');
  }
});

test('X1：recommendTeammates は100人の名鑑（ランダム・見本の選手）でも M13 の全部を調べる実装と同じ結果', () => {
  const rosters = [randomRoster(9001, 100, false), randomRoster(9002, 100, true), Dopa.fixtures.samplePlayers(1, 100)];
  const selves = [
    { kind: 'batter', position: 'short', abilities: [] },
    { kind: 'pitcher', position: 'pitcher', abilities: [{ id: 'talent:velocity' }] },
    randomSelf(9003),
  ];
  rosters.forEach((roster, i) => {
    const self = selves[i];
    sameResult(E.recommendTeammates(self, roster), recommendM13(self, roster), '名鑑 ' + i);
  });
  // config を渡す形（3番目の引数が object）も同じ
  const c2 = Dopa.createConfig({ teammates: { maxCount: 2 } });
  sameResult(E.recommendTeammates(selves[0], rosters[2], c2), recommendM13(selves[0], rosters[2], c2), 'config を渡す形');
});

test('X1：recommendTeammates は合計・評価の和の差が 1e-9 未満なら同じとみなす（M13 と同じ引き分けの扱い）', () => {
  const self = { kind: 'batter', position: 'short', abilities: [] };
  const base = { name: 'テスト', kind: 'batter', position: 'short', mode: 'normal', potentialAdjust: 0, abilities: [] };
  // 合計：A の成長ボーナスを S より 1e-12 だけ大きくした config。S の選手（評価が高い）が選ばれる（小数の差では選ばない）
  const cTie = Dopa.createConfig({ teammates: { bonusByRank: Object.assign({}, C.teammates.bonusByRank, { A: C.teammates.bonusByRank.S + 1e-12 }) } });
  const byTotal = [Object.assign({ id: 'pa', overall: 75, createdAt: 2 }, base), Object.assign({ id: 'ps', overall: 85, createdAt: 1 }, base)];
  const t1 = E.recommendTeammates(self, byTotal, 1, cTie);
  sameResult(t1, recommendM13(self, byTotal, 1, cTie), '合計の引き分け');
  deq(t1.ids, ['ps']);
  // 評価の和：80.2 と 80.2 + 1e-12 は同じ評価。並び（新しい順）で先の選手が選ばれる
  const byEval = [Object.assign({ id: 'phi', overall: 80.2 + 1e-12, createdAt: 1 }, base), Object.assign({ id: 'plo', overall: 80.2, createdAt: 9 }, base)];
  const t2 = E.recommendTeammates(self, byEval, 1);
  sameResult(t2, recommendM13(self, byEval, 1), '評価の和の引き分け');
  deq(t2.ids, ['plo']);
});

test('X1：recommendTeammates の100人の時間（Node。目安 20ms 以下。D-153 (3)）', (t) => {
  const players = Dopa.fixtures.samplePlayers(1, 100);
  const self = { kind: 'batter', position: 'short', abilities: [] };
  const times = [];
  for (let i = 0; i < 5; i++) {
    const t0 = process.hrtime.bigint();
    E.recommendTeammates(self, players);
    times.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  t.diagnostic('recommendTeammates 100人：' + times.map((x) => x.toFixed(1)).join('・') + ' ms');
  // 測定の揺れ（遅いマシン、並列のテスト）で落ちないよう、合否は M13 の約96ms を十分に下回るかだけを見る
  assert.ok(Math.min(...times) < 60, '100人で ' + Math.min(...times).toFixed(1) + 'ms');
});

// ---------------------------------------------------------------------------
// sim：参考の「4回引いていちばんよいもの」（D-150 (6)）
// ---------------------------------------------------------------------------

test('sim：pickBestDraw は引き直しを使い切り（M16：回数を渡す。上限で止まる）、天才型 → 初期の総合 → 才の数−マイナスの数 でいちばんよい抽選の state を返す', () => {
  const keyOf = (p) => {
    let t = 0;
    for (const a of p.abilities) {
      const k = core.abilities.kindOf(a.id, C);
      t += k === 'minus' ? -1 : k ? 1 : 0;
    }
    return [p.genius ? 1 : 0, core.draft.overall(p.initialStats), t];
  };
  const better = (a, b) => {
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return false;
  };
  for (let seed = 1; seed <= 60; seed++) {
    const a = toTeammates(seed);
    const before = JSON.stringify(a.state);
    const best = core.sim.pickBestDraw(a.state, 3, C);
    assert.equal(JSON.stringify(a.state), before, '元の state は変えない');
    // 回数が上限（3）より多くても、引き直せなくなったところで止まる
    if (seed <= 5) deq(core.sim.pickBestDraw(a.state, 10, C), best);
    const draws = [a.state];
    for (let k = 1; k <= 3; k++) draws.push(E.step(draws[k - 1], { type: 'reroll' }).state);
    let want = draws[0];
    for (const d of draws.slice(1)) if (better(keyOf(d.player), keyOf(want.player))) want = d;
    deq(best, want, 'seed ' + seed);
  }
});

test('sim：rerollBest の spec だけが引き直す。ふだんの spec の形と結果は変わらない。天才型は増える', () => {
  const plain = core.sim.specOf({ n: 50, seed: 7, mode: 'normal', teammateBonus: 0.09 }, C);
  assert.equal('rerollBest' in plain, false);
  // M16（T-1601、D-183 (4)）：rerollBest は引き直しの回数（1以上の整数。true などは例外）
  const best = core.sim.specOf({ n: 50, seed: 7, mode: 'normal', teammateBonus: 0.09, rerollBest: 3 }, C);
  assert.equal(best.rerollBest, 3);
  assert.throws(() => core.sim.specOf({ n: 50, rerollBest: true }, C));
  const a = core.sim.finish(plain, core.sim.simulate(plain, 0, 300, C), C);
  const b = core.sim.finish(best, core.sim.simulate(best, 0, 300, C), C);
  assert.equal('rerollBest' in a.extra, false);
  assert.equal(b.extra.rerollBest, 3);
  assert.ok(b.extra.population.genius >= a.extra.population.genius);
  // 1人ずつ：いちばんよい抽選は天才型を逃さない
  for (let i = 0; i < 40; i++) {
    const p0 = core.sim.playOne({ seed: 7 + i, mode: 'normal', policy: 'smart', teammateBonus: 0.09 }, C).state;
    const p1 = core.sim.playOne({ seed: 7 + i, mode: 'normal', policy: 'smart', teammateBonus: 0.09, rerollBest: 3 }, C).state;
    if (p0.player.genius) assert.equal(p1.player.genius, true);
    assert.equal(p0.setup.rerolls, 0);
    // 選んだ抽選の state から続けるので、rerolls・draws は選んだ抽選の番号（0〜max）
    assert.ok(p1.setup.rerolls >= 0 && p1.setup.rerolls <= C.player.reroll.max);
    assert.equal(p1.setup.draws, p1.setup.rerolls);
  }
});

test('sim：stage2Plan に rerollBest（config.sim.rerollBest のモード・ボーナスで counts の回数ごとに1行、nRerollBest 人。M16）。overview・schools は今までどおり', () => {
  const plan = Dopa.sim.stage2Plan({ seed: 2, n: 20, nBig: 30, nSchool: 25, nI9: 40, nRerollBest: 15 });
  assert.equal(plan.overview.length, 9);
  assert.equal(plan.schools.length, 4);
  assert.equal(plan.overview.some((s) => s.rerollBest), false);
  const row = (count) => ({ n: 15, seed: 2, mode: 'normal', teammateBonus: 0.09, policy: 'smart', forcedSchools: null, forcedSchoolsStrict: false, rerollBest: count });
  deq(plan.rerollBest, [row(10), row(50)]);
  assert.equal(Dopa.sim.stage2Plan({ scale: 0.5 }).rerollBest[0].n, C.sim.cli.stage2.nRerollBest / 2);
});
