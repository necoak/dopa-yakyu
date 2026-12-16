'use strict';
// T-108：自動プレイ（src/engine/sim.js、Dopa.sim）と仮の状態（src/engine/fixtures.js、Dopa.fixtures）、公開名
// docs/api.md 1節（公開名）、11節（Dopa.save）、12節（画面IDと仮の状態）、14節（Dopa.sim）、15節（kind = 'real'）
// 企画書：バランス設計 ＞ 試算の前提（進学先の選び方）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const SIM = Dopa.sim;
const F = Dopa.fixtures;
const POSITIONS = Object.keys(C.player.positions);
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);

// ---------------------------------------------------------------------------
// 公開名（api.md 1節・15節）
// ---------------------------------------------------------------------------

test('公開名：Dopa.engine（kind real）・view・save・fixtures・sim がつながっている', () => {
  assert.equal(E.kind, 'real');
  for (const k of ['newGame', 'step', 'validateName', 'teammateEval', 'teammateBonusTotal', 'regularChance', 'scoutBreakdown', 'draftChance', 'toSavedPlayer']) {
    assert.equal(typeof E[k], 'function', 'Dopa.engine.' + k);
  }
  for (const k of ['statValue', 'rank', 'overall', 'overallRank', 'velocityKmh', 'gradeLabel', 'abilityLabel', 'abilityKind', 'routeLabel', 'draftRankLabel', 'sortPlayers']) {
    assert.equal(typeof Dopa.view[k], 'function', 'Dopa.view.' + k);
  }
  for (const k of ['emptyStore', 'parse', 'serialize', 'addPlayer', 'removePlayer', 'findPlayer']) {
    assert.equal(typeof Dopa.save[k], 'function', 'Dopa.save.' + k);
  }
  for (const k of ['forScreen', 'samplePlayers']) assert.equal(typeof F[k], 'function', 'Dopa.fixtures.' + k);
  for (const k of ['autoAction', 'playOne', 'run', 'overview']) assert.equal(typeof SIM[k], 'function', 'Dopa.sim.' + k);
  // 公開名は凍結（UI が書き換えられない）
  assert.ok(Object.isFrozen(E) && Object.isFrozen(Dopa.view) && Object.isFrozen(Dopa.save));
});

test('Dopa.save：保存の往復と、emptyStore の形', () => {
  deq(Dopa.save.emptyStore(), { v: 1, players: [] });
  // 入団で終わる最初の seed（M15 で乱数の並びが変わり、seed 3 は引退で終わるようになった）
  let saved = null;
  for (let seed = 3; !saved; seed++) saved = SIM.playOne({ seed }).saved;
  const store = Dopa.save.addPlayer(Dopa.save.emptyStore(), saved).store;
  const back = Dopa.save.parse(Dopa.save.serialize(store));
  assert.equal(back.ok, true);
  deq(back.store, store);
  deq(Dopa.save.findPlayer(back.store, saved.id), saved);
  deq(Dopa.save.removePlayer(back.store, saved.id), Dopa.save.emptyStore());
});

// ---------------------------------------------------------------------------
// autoAction
// ---------------------------------------------------------------------------

function stateAt(seed, until, opts) {
  let { state } = E.newGame({ seed });
  while (!until(state)) {
    if (state.phase === 'result') throw new Error('届きません');
    state = E.step(state, SIM.autoAction(state, opts || {})).state;
  }
  return state;
}

test('autoAction：モード・名前・守備位置（seed % 7 番目）・チームメイト・そのほか', () => {
  const s0 = E.newGame({ seed: 10 }).state;
  deq(SIM.autoAction(s0, {}), { type: 'chooseMode', mode: 'normal' });
  deq(SIM.autoAction(s0, { mode: 'easy' }), { type: 'chooseMode', mode: 'easy' });
  const s1 = stateAt(10, (s) => s.phase === 'create');
  deq(SIM.autoAction(s1, {}), { type: 'createPlayer', name: 'ドパ太郎', position: POSITIONS[10 % 7] });
  deq(SIM.autoAction(s1, { position: 'pitcher', name: '投げ太' }), { type: 'createPlayer', name: '投げ太', position: 'pitcher' });
  const s2 = stateAt(10, (s) => s.phase === 'teammates');
  deq(SIM.autoAction(s2, {}), { type: 'chooseTeammates', teammates: [] });
  const mate = makeSaved(C);
  deq(SIM.autoAction(s2, { teammates: [mate] }), { type: 'chooseTeammates', teammates: [mate] });
  const s3 = stateAt(10, (s) => s.phase === 'spin');
  deq(SIM.autoAction(s3, {}), { type: 'spin' });
  assert.equal(SIM.autoAction({ phase: 'result', pending: null }, {}), null);
});

test('autoAction：smart は「総合 − 基準」のしきい値と好みの順で選ぶ（参照シミュレーションの choose）', () => {
  const s = stateAt(11, (st) => st.phase === 'school');
  const base = C.schools.regularBase[s.pending.stage];
  const pick = (overallValue, types) => {
    const st = json(s);
    for (const k of Object.keys(st.player.stats)) st.player.stats[k] = overallValue;
    st.pending.offers = types.map((type, index) => ({ index, school: { type, stage: st.pending.stage, name: 'x', label: 'x' } }));
    return types[SIM.autoAction(st, { policy: 'smart' }).index];
  };
  const T = C.sim.schoolChoice.thresholds;
  assert.equal(pick(base + T.elite, ['public', 'elite', 'rising']), 'elite');
  assert.equal(pick(base + T.elite - 0.01, ['public', 'elite', 'rising']), 'rising');
  assert.equal(pick(base + T.elite, ['public', 'rising', 'poor']), 'rising', '強豪がなければ新設');
  assert.equal(pick(base + T.rising, ['public', 'elite', 'rising']), 'rising');
  assert.equal(pick(base + T.rising - 0.01, ['public', 'elite', 'rising']), 'public');
  assert.equal(pick(base + T.public, ['public', 'poor', 'rising']), 'public');
  assert.equal(pick(base + T.public - 0.01, ['public', 'poor', 'rising']), 'poor');
  assert.equal(pick(base + T.public - 0.01, ['public', 'elite', 'rising']), 'public', '貧乏がなければ普通');
});

test('autoAction：forcedSchools は候補にあれば優先、なければ smart。random は state の乱数を進めない', () => {
  const s = stateAt(12, (st) => st.phase === 'school');
  const types = s.pending.offers.map((o) => o.school.type);
  for (const t of types) {
    assert.equal(SIM.autoAction(s, { forcedSchools: { [s.pending.stage]: t } }).index, types.indexOf(t));
  }
  // M15（Y3）：候補はいつも4種類すべてなので、候補にない種類は表にない種類で確かめる
  deq(types, json(C.schools.offerOrder));
  deq(SIM.autoAction(s, { forcedSchools: { [s.pending.stage]: 'kids' } }), SIM.autoAction(s, { policy: 'smart' }));
  const before = JSON.stringify(s);
  const counts = new Array(C.schools.offerCount).fill(0);
  for (let i = 0; i < 300; i++) {
    const st = stateAt(100 + i, (x) => x.phase === 'school');
    counts[SIM.autoAction(st, { policy: 'random' }).index]++;
  }
  assert.equal(JSON.stringify(s), before);
  for (const c of counts) assert.ok(c > 45, 'random はどの候補も選ぶ: ' + counts);
});

test('playOne：結果まで進め、saved は state.result。同じ opts なら同じ結果', () => {
  // 入団で終わる seed と、指名されず引退で終わる seed を探す（M15 で乱数の並びが変わり、M14 までの seed 22・21 から変わった。
  // 超接待の指名率は9割を超えるので、引退の seed は通常モードで探す）
  let joinSeed = 1;
  while (!SIM.playOne({ seed: joinSeed, mode: 'veryEasy', now: 5 }).saved) joinSeed++;
  const r = SIM.playOne({ seed: joinSeed, mode: 'veryEasy', now: 5 });
  assert.equal(r.state.phase, 'result');
  deq(r.saved, r.state.result);
  assert.equal(r.saved.mode, 'veryEasy');
  assert.equal(r.saved.createdAt, 5);
  deq(SIM.playOne({ seed: joinSeed, mode: 'veryEasy', now: 5 }), r);
  // 引退で終わったときは保存しない（saved は null）
  let quitSeed = 1;
  while (SIM.playOne({ seed: quitSeed, mode: 'normal', now: 5 }).state.ending.reason !== 'lastDraft') quitSeed++;
  const q = SIM.playOne({ seed: quitSeed, mode: 'normal', now: 5 });
  assert.equal(q.state.phase, 'result');
  assert.equal(q.state.ending.reason, 'lastDraft');
  assert.equal(q.saved, null);
  assert.equal(SIM.playOne({ seed: 21, teammateBonus: 0.15 }).state.teammateBonus, 0.15);
});

test('run・overview：SimReport の形（集計の作り込みは T-109）', () => {
  const rep = SIM.run({ n: 30, seed: 1, mode: 'easy', teammateBonus: 0.09 });
  deq(Object.keys(rep), ['n', 'mode', 'teammateBonus', 'seed', 'draftRate', 'routes', 'finalOverall', 'extra']);
  assert.equal(rep.n, 30);
  assert.equal(rep.mode, 'easy');
  deq(Object.keys(rep.routes), ['high', 'university', 'workHigh', 'workUniv', 'undrafted']);
  const total = Object.values(rep.routes).reduce((a, r) => a + r.count, 0);
  assert.equal(total, 30);
  assert.ok(Math.abs(rep.draftRate - (30 - rep.routes.undrafted.count) / 30) < 1e-12);
  const f = rep.finalOverall;
  assert.ok(f.p50 <= f.p99 && f.p99 <= f.max && f.mean <= f.max);
  const ov = SIM.overview({ n: 5, seed: 2 });
  assert.equal(ov.rows.length, 9);
  deq(ov.rows.map((r) => [r.mode, r.teammateBonus]), [
    ['normal', 0], ['normal', 0.09], ['normal', 0.15],
    ['easy', 0], ['easy', 0.09], ['easy', 0.15],
    ['veryEasy', 0], ['veryEasy', 0.09], ['veryEasy', 0.15],
  ]);
});

// ---------------------------------------------------------------------------
// fixtures（api.md 12節）
// ---------------------------------------------------------------------------

test('forScreen：画面ごとの局面。同じ seed なら同じ状態、知らない画面は空', () => {
  for (const seed of [1, 2, 7]) {
    const mode = F.forScreen('mode', seed);
    assert.equal(mode.state.phase, 'mode');
    deq(mode.events, []);
    const create = F.forScreen('create', seed);
    assert.equal(create.state.phase, 'create');
    assert.equal(create.state.mode, 'normal');
    deq(create.events, [{ type: 'modeChosen', mode: 'normal' }]);
    const tm = F.forScreen('teammates', seed);
    assert.equal(tm.state.phase, 'teammates');
    assert.equal(tm.state.player.name, 'ドパ太郎');
    assert.equal(tm.state.player.position, POSITIONS[seed % 7]);
    assert.equal(tm.players.length, 6);
    const school = F.forScreen('school', seed);
    assert.equal(school.state.phase, 'school');
    assert.equal(school.state.pending.stage, 'junior');
    const regular = F.forScreen('regular', seed);
    assert.equal(regular.state.phase, 'spin');
    assert.equal(regular.state.career.stage, 'high');
    assert.ok(['elite', 'public'].includes(regular.state.career.school.type));
    const rc = regular.events.find((e) => e.type === 'regularCheck');
    assert.ok(rc, 'regularCheck がある');
    assert.equal(rc.guaranteed, false);
    const play = F.forScreen('play', seed);
    assert.equal(play.state.phase, 'spin');
    assert.equal(play.state.career.spin, 2);
    assert.equal(play.events[0].type, 'spin');
    const tour = F.forScreen('tournament', seed);
    assert.equal(tour.state.phase, 'tournament');
    const draft = F.forScreen('draft', seed);
    assert.equal(draft.state.phase, 'draft');
    assert.equal(draft.state.pending.kind, 'high');
    // M6：result は入団で終わった状態（引退した seed は飛ばして探す。docs/api.md 12節）
    const result = F.forScreen('result', seed);
    assert.equal(result.state.phase, 'result');
    assert.ok(result.state.result);
    assert.equal(result.state.ending.type, 'joined');
    assert.ok(result.state.seed >= seed && result.state.seed < seed + C.sim.fixtureSearchMax);
    const evTypes = result.events.map((e) => e.type);
    assert.ok(evTypes.includes('draftDecision') && evTypes.includes('draftBonus'), evTypes.join(','));
    assert.equal(evTypes[evTypes.length - 1], 'gameEnded');
    // 探した seed より前の seed は引退で終わる
    for (let k = seed; k < result.state.seed; k++) assert.equal(SIM.playOne({ seed: k, policy: 'smart', mode: 'normal' }).saved, null);
    const roster = F.forScreen('roster', seed);
    assert.equal(roster.state, null);
    assert.equal(roster.players.length, 6);
    for (const id of ['title', 'howto', 'sim', 'nope']) deq(F.forScreen(id, seed), { state: null, events: [], players: [] });
    deq(F.forScreen('draft', seed), draft, '同じ seed なら同じ');
  }
  // seed を省くと 1
  deq(F.forScreen('play'), F.forScreen('play', 1));
});

test('samplePlayers：保存データとして読め、seed をずらした playOne と同じ（M6：入団で終わった seed だけ）', () => {
  const players = F.samplePlayers(5, 4);
  assert.equal(players.length, 4);
  assert.equal(new Set(players.map((p) => p.id)).size, 4);
  // seed 5, 6, … を順に回し、引退で終わった seed は飛ばす
  let seed = 5;
  players.forEach((p, j) => {
    assert.ok(Dopa.core.save.normalizePlayer(p), '形が正しい');
    const name = C.sim.sampleNames[(5 + j) % C.sim.sampleNames.length];
    let r = SIM.playOne({ seed, now: j + 1, policy: 'smart', mode: 'normal', name });
    while (!r.saved) {
      seed++;
      r = SIM.playOne({ seed, now: j + 1, policy: 'smart', mode: 'normal', name });
    }
    deq(p, r.saved);
    assert.equal(p.drafted, true);
    assert.equal(p.createdAt, j + 1);
    assert.equal(p.name, name);
    seed++;
  });
  // D-032：見本の選手の名前はばらける（config.sim.sampleNames、すべて名前として正しい）
  assert.equal(new Set(players.map((p) => p.name)).size, 4);
  assert.ok(C.sim.sampleNames.length >= C.sim.fixtureSampleCount);
  assert.equal(new Set(C.sim.sampleNames).size, C.sim.sampleNames.length);
  for (const nm of C.sim.sampleNames) assert.equal(E.validateName(nm).ok, true, nm);
  const six = F.samplePlayers(1, C.sim.fixtureSampleCount);
  assert.equal(new Set(six.map((p) => p.name)).size, C.sim.fixtureSampleCount);
  // チームメイトにできる
  const st = F.forScreen('teammates', 5).state;
  const r = E.step(st, { type: 'chooseTeammates', teammates: players.slice(0, 3) });
  assert.equal(r.state.teammates.length, 3);
});
