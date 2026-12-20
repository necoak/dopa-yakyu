'use strict';
// T-108・T-601：状態と操作（src/engine/game.js）と、1プレイを操作だけで最後まで進めること
// 企画書：基本ゲームループ（1回のプレイの流れ、年表）、進路とドラフト（フローチャート、ドラフトのあとの選択）
// 決定：D-021（新設の公式戦）、D-026（節目の抽選はドラフトの前）、D-030（進む先は総合）、D-053・D-054（ドラフトの
//   あとの選択と引退）。ドラフトのあとの選択の細かい規則は game-draft.test.js
// docs/api.md 2節（純粋さ・エラー）、4節（State）、5節（newGame・step）、6節（phase と pending）、7節（イベントの順番）、8節
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const SIM = Dopa.sim;
const MODES = Object.keys(C.modes);
const POSITIONS = Object.keys(C.player.positions);
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);

// phase と pending.type の対応（docs/api.md 6節）
const PENDING_OF_PHASE = {
  mode: 'chooseMode',
  create: 'createPlayer',
  teammates: 'chooseTeammates',
  school: 'chooseSchool',
  spin: 'spin',
  tournament: 'playTournament',
  draft: 'draft',
  draftChoice: 'decideDraft',
  result: null,
};
const STATE_KEYS = ['v', 'seed', 'rng', 'createdAt', 'phase', 'pending', 'mode', 'player', 'teammates', 'teammateBonus', 'career', 'result', 'ending', 'setup'];
const EVENT_TYPES = [
  'modeChosen', 'playerCreated', 'geniusRevealed', 'abilityGained', 'abilityMissed', 'abilityLost', 'teammatesJoined', 'stageStarted',
  'yearStarted', 'regularCheck', 'zone', 'poorLuck', 'spin', 'tournamentSkipped', 'tournament', 'milestone', 'growthTypeRevealed',
  'stageEnded', 'draft', 'draftDecision', 'draftBonus', 'routeDecided', 'gameEnded', 'releaseCheck',
  'breakthrough', // M14（X5）
];
// 年表どおりの段階の並び（ルートごと）と、そのスピン数
const STAGE_PATHS = {
  high: ['elementary', 'junior', 'high'],
  university: ['elementary', 'junior', 'high', 'university'],
  workUniv: ['elementary', 'junior', 'high', 'university', 'workUniv'],
  workHigh: ['elementary', 'junior', 'high', 'workHigh'],
};
const spinsOf = (path) => path.reduce((a, s) => a + C.timeline.stages[s].spins, 0);

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

function codeOf(fn) {
  try {
    fn();
  } catch (e) {
    return e.code || 'NO_CODE:' + e.message;
  }
  return null;
}

// newGame から行動を選ぶ関数 choose で最後まで進め、全部の step を記録する
function playLog(opts, choose) {
  let { state } = E.newGame({ seed: opts.seed, now: opts.now || 0, id: opts.id, teammateBonus: opts.teammateBonus });
  const steps = [];
  for (let i = 0; state.phase !== 'result'; i++) {
    if (i > 200) throw new Error('終わらない');
    const action = choose ? choose(state) : SIM.autoAction(state, opts);
    const r = E.step(state, action);
    steps.push({ before: state, action, events: r.events, after: r.state });
    state = r.state;
  }
  return { state, steps };
}

// ---------------------------------------------------------------------------
// newGame
// ---------------------------------------------------------------------------

test('newGame：phase mode、pending chooseMode、events は空。state の形（4節）', () => {
  const r = E.newGame({ seed: 12345, now: 1764900000000 });
  deq(r.events, []);
  const s = r.state;
  deq(Object.keys(s), STATE_KEYS);
  assert.equal(s.v, 1);
  assert.equal(s.seed, 12345);
  assert.equal(s.createdAt, 1764900000000);
  assert.equal(s.phase, 'mode');
  deq(s.pending, { type: 'chooseMode', modes: ['normal', 'easy', 'veryEasy'] });
  assert.equal(s.mode, null);
  assert.equal(s.player, null);
  deq(s.teammates, []);
  assert.equal(s.teammateBonus, 0);
  assert.equal(s.career, null);
  assert.equal(s.result, null);
  assert.equal(s.ending, null);
  assert.ok(Dopa.core.rng.isState(s.rng));
  deq(JSON.parse(JSON.stringify(s)), s, 'JSON で写せる');
});

test('newGame：seed は >>> 0 で直す。now の既定は 0。seed がなければ BAD_ACTION', () => {
  assert.equal(E.newGame({ seed: -1 }).state.seed, 4294967295);
  assert.equal(E.newGame({ seed: 4294967296 + 5 }).state.seed, 5);
  assert.equal(E.newGame({ seed: 3 }).state.createdAt, 0);
  assert.equal(codeOf(() => E.newGame({})), 'BAD_ACTION');
  assert.equal(codeOf(() => E.newGame({ seed: 'x' })), 'BAD_ACTION');
  assert.equal(codeOf(() => E.newGame({ seed: Infinity })), 'BAD_ACTION');
});

test('newGame：seed は number 型の有限の数だけ。\'\'・true・数字の文字列・配列なども BAD_ACTION（T-308）', () => {
  for (const bad of ['', ' ', true, false, '12', [], [5], {}, NaN, -Infinity, 10n]) {
    assert.equal(codeOf(() => E.newGame({ seed: bad })), 'BAD_ACTION', typeof bad + ' ' + String(bad));
  }
  assert.equal(codeOf(() => E.newGame(null)), 'BAD_ACTION');
  assert.equal(E.newGame({ seed: 0 }).state.seed, 0);
  assert.equal(E.newGame({ seed: 2.7 }).state.seed, 2, '小数は切り捨て（これまでどおり）');
});

test('選手を作る前の選手ID：state.setup.playerId に置き、createPlayer でその ID を使う（opts.id、なければ乱数）', () => {
  const a = E.newGame({ seed: 77 }).state;
  assert.match(a.setup.playerId, /^p[0-9a-z]{8}$/);
  assert.equal(E.newGame({ seed: 77 }).state.setup.playerId, a.setup.playerId, '同じ seed なら同じ ID');
  assert.notEqual(E.newGame({ seed: 78 }).state.setup.playerId, a.setup.playerId);
  const b = E.newGame({ seed: 77, id: 'pfixed01' }).state;
  assert.equal(b.setup.playerId, 'pfixed01');
  const played = playLog({ seed: 77, id: 'pfixed01' });
  assert.equal(played.state.player.id, 'pfixed01');
  // 保存データの ID（M9 で seed 77 は引退で終わるようになったので、入団で終わる seed を探して確かめる）
  let joined = null;
  for (let seed = 77; seed < 140 && !joined; seed++) {
    const x = playLog({ seed, id: 'pfixed01' });
    if (x.state.result) joined = x;
  }
  assert.ok(joined, '入団で終わる seed がある');
  assert.equal(joined.state.result.id, 'pfixed01');
  assert.equal(playLog({ seed: 77 }).state.player.id, a.setup.playerId);
  // 保存データとして読めない ID は受け付けない
  for (const bad of ['x123', 'p', '', 123]) assert.equal(codeOf(() => E.newGame({ seed: 1, id: bad })), 'BAD_ACTION', String(bad));
});

test('newGame の teammateBonus（sim 専用）：0〜上限に収め（M16：上限なしなら0以上）、チームメイトを選ばなくてもその値を使う', () => {
  const s = E.newGame({ seed: 1, teammateBonus: 0.09 }).state;
  assert.equal(s.teammateBonus, 0.09);
  assert.equal(s.setup.teammateBonus, 0.09);
  // M16（T-1601、D-184）：上限なし（bonusCap が null）なら切らない。M15 の値（上限0.15）なら0.15で切る
  assert.equal(E.newGame({ seed: 1, teammateBonus: 0.5 }).state.teammateBonus, 0.5);
  const m15 = Dopa.createConfig({ teammates: { bonusCap: 0.15 } });
  assert.equal(E.newGame({ seed: 1, teammateBonus: 0.5 }, m15).state.teammateBonus, 0.15);
  assert.equal(E.newGame({ seed: 1, teammateBonus: -1 }).state.teammateBonus, 0);
  assert.equal(E.newGame({ seed: 1 }).state.setup.teammateBonus, null);
  // チームメイトなしで小1まで進めても 0.09 のまま。スピンの倍率に 1.09 がかかる
  const log = playLog({ seed: 1, teammateBonus: 0.09 });
  const firstSpin = log.steps.find((x) => x.action.type === 'spin');
  assert.equal(firstSpin.before.teammateBonus, 0.09);
  const ev = firstSpin.events.find((e) => e.type === 'spin');
  assert.ok(Math.abs(ev.multParts.teammates - 1.09) < 1e-12);
  // 指定がなければ選んだチームメイトの合計（M8：相性をかけたあとの合計。D-068）
  const mates = [makeSaved(C, { id: 'pm1', overall: 80 }), makeSaved(C, { id: 'pm2', overall: 72 })];
  const log2 = playLog({ seed: 1, teammates: mates });
  assert.ok(Math.abs(log2.state.teammateBonus - E.teammateBonusTotalFor(log2.state.player, mates)) < 1e-12);
  // 固定値があれば相性によらずその値（sim 専用。相性のあとの合計として扱う）
  const log3 = playLog({ seed: 1, teammates: mates, teammateBonus: 0.09 });
  assert.equal(log3.state.teammateBonus, 0.09);
});

// ---------------------------------------------------------------------------
// 正しくない行動
// ---------------------------------------------------------------------------

function stateAt(seed, phase) {
  let { state } = E.newGame({ seed });
  while (state.phase !== phase) {
    if (state.phase === 'result') throw new Error(phase + ' に届きません');
    state = E.step(state, SIM.autoAction(state, {})).state;
  }
  return state;
}

test('正しくない行動：pending と違う種類は BAD_PHASE、中身の誤りは BAD_ACTION。state は変わらない', () => {
  const cases = [
    ['mode', { type: 'spin' }, 'BAD_PHASE'],
    ['mode', { type: 'chooseMode', mode: 'hard' }, 'BAD_ACTION'],
    ['mode', { type: 'chooseMode' }, 'BAD_ACTION'],
    ['mode', null, 'BAD_ACTION'],
    ['mode', { mode: 'normal' }, 'BAD_ACTION'],
    ['create', { type: 'createPlayer', name: '', position: 'short' }, 'BAD_ACTION'],
    ['create', { type: 'createPlayer', name: '   ', position: 'short' }, 'BAD_ACTION'],
    ['create', { type: 'createPlayer', name: 'あいうえおかきくけ', position: 'short' }, 'BAD_ACTION'],
    ['create', { type: 'createPlayer', name: 'ドパ', position: 'dh' }, 'BAD_ACTION'],
    ['create', { type: 'chooseMode', mode: 'normal' }, 'BAD_PHASE'],
    ['teammates', { type: 'chooseTeammates' }, 'BAD_ACTION'],
    ['teammates', { type: 'chooseTeammates', teammates: 'x' }, 'BAD_ACTION'],
    ['teammates', { type: 'chooseTeammates', teammates: [{ id: 'p1' }] }, 'BAD_ACTION'],
    ['teammates', { type: 'chooseTeammates', teammates: Array(4).fill(makeSaved(C)) }, 'BAD_ACTION'],
    ['teammates', { type: 'spin' }, 'BAD_PHASE'],
    ['school', { type: 'chooseSchool', index: C.schools.offerCount }, 'BAD_ACTION'], // M15（Y3）：候補は4つ（0〜3）
    ['school', { type: 'chooseSchool', index: -1 }, 'BAD_ACTION'],
    ['school', { type: 'chooseSchool', index: 1.5 }, 'BAD_ACTION'],
    ['school', { type: 'chooseSchool', index: '0' }, 'BAD_ACTION'],
    ['school', { type: 'chooseSchool' }, 'BAD_ACTION'],
    ['school', { type: 'spin' }, 'BAD_PHASE'],
    ['spin', { type: 'playTournament' }, 'BAD_PHASE'],
    ['spin', { type: 'draft' }, 'BAD_PHASE'],
    ['tournament', { type: 'spin' }, 'BAD_PHASE'],
    ['draft', { type: 'spin' }, 'BAD_PHASE'],
    ['draft', { type: 'chooseSchool', index: 0 }, 'BAD_PHASE'],
    ['draft', { type: 'decideDraft', choice: 'join' }, 'BAD_PHASE'],
    // ドラフトのあとの選択（M6、D-054）：options にない choice は BAD_ACTION
    ['draftChoice', { type: 'draft' }, 'BAD_PHASE'],
    ['draftChoice', { type: 'spin' }, 'BAD_PHASE'],
    ['draftChoice', { type: 'decideDraft' }, 'BAD_ACTION'],
    ['draftChoice', { type: 'decideDraft', choice: 'yes' }, 'BAD_ACTION'],
    ['draftChoice', { type: 'decideDraft', choice: 0 }, 'BAD_ACTION'],
    ['draftChoice', { type: 'decideDraft', choice: 'JOIN' }, 'BAD_ACTION'],
    ['result', { type: 'spin' }, 'BAD_PHASE'],
    ['result', { type: 'draft' }, 'BAD_PHASE'],
    ['result', { type: 'decideDraft', choice: 'join' }, 'BAD_PHASE'],
  ];
  for (const [phase, action, code] of cases) {
    const st = deepFreeze(stateAt(5, phase));
    const before = JSON.stringify(st);
    assert.equal(codeOf(() => E.step(st, action)), code, phase + ' ' + JSON.stringify(action));
    assert.equal(JSON.stringify(st), before, 'state は変わらない');
  }
  assert.equal(codeOf(() => E.step(null, { type: 'spin' })), 'BAD_PHASE');
});

test('名前：前後の空白を除き、8文字ちょうどは通る。文字数は Array.from で数える', () => {
  const st = stateAt(6, 'create');
  const r = E.step(st, { type: 'createPlayer', name: '  ドパ太郎  ', position: 'pitcher' });
  assert.equal(r.state.player.name, 'ドパ太郎');
  assert.equal(r.state.player.kind, 'pitcher');
  assert.equal(E.step(st, { type: 'createPlayer', name: 'あいうえおかきく', position: 'short' }).state.player.name, 'あいうえおかきく');
  // サロゲートペアの絵文字8つは8文字
  assert.equal(E.step(st, { type: 'createPlayer', name: '\u{1F600}'.repeat(8), position: 'short' }).state.phase, 'teammates');
  deq(E.validateName('  a  '), { ok: true, name: 'a', error: null });
  deq(E.validateName(''), { ok: false, name: '', error: 'empty' });
  deq(E.validateName('123456789'), { ok: false, name: '123456789', error: 'tooLong' });
  deq(E.validateName('ドパ\n太郎'), { ok: false, name: 'ドパ\n太郎', error: 'badChar' });
  assert.equal(codeOf(() => E.step(E.step(E.newGame({ seed: 1 }).state, { type: 'chooseMode', mode: 'normal' }).state, { type: 'createPlayer', name: 'a\nb', position: 'short' })), 'BAD_ACTION');
});

// ---------------------------------------------------------------------------
// 1プレイを最後まで（多数のシード × 3モード × 投手・野手）
// ---------------------------------------------------------------------------

function checkPlay(log, mode, kind) {
  const label = 'seed ' + log.steps[0].before.seed + ' ' + mode + ' ' + kind;
  const final = log.state;
  // 局面と pending の対応、state の形
  for (const st of [log.steps[0].before].concat(log.steps.map((x) => x.after))) {
    assert.ok(Object.prototype.hasOwnProperty.call(PENDING_OF_PHASE, st.phase), label + ' phase ' + st.phase);
    if (st.phase === 'result') assert.equal(st.pending, null);
    else assert.equal(st.pending.type, PENDING_OF_PHASE[st.phase], label);
    deq(Object.keys(st), STATE_KEYS);
    if (st.phase === 'spin') assert.equal(st.pending.reels, C.player.stats[kind].length);
    if (st.player) {
      deq(Object.keys(st.player.stats), C.player.stats[kind]);
      // M14（X5）：上限は能力ごと（突破した能力は breakthrough.cap、ほかはモードの上限）。突破は通常モードだけ
      const broken = st.player.breakthroughs || [];
      if (!C.breakthrough.modes.includes(mode)) assert.equal(broken.length, 0, label + ' 突破しないモード');
      for (const k of Object.keys(st.player.stats)) {
        const v = st.player.stats[k];
        const cap = E.statCapOf(st.player, k, mode);
        assert.equal(cap, broken.includes(k) ? C.breakthrough.cap : C.modes[mode].statCap);
        assert.ok(Number.isFinite(v) && v >= 0 && v <= cap, label + ' ' + k + '=' + v);
      }
      const ids = st.player.abilities.map((a) => a.id);
      // M16（T-1601、D-186）：上限なし（maxCount が null）なら config にある識別子の数まで（core.abilities.lengthLimit）
      assert.ok(ids.length <= Dopa.core.abilities.lengthLimit(C), label + ' 特殊能力が多すぎる');
      assert.equal(new Set(ids).size, ids.length, label + ' 特殊能力が重なっている');
    }
  }
  // 行動のたびの events
  for (const x of log.steps) {
    for (const e of x.events) assert.ok(EVENT_TYPES.includes(e.type), label + ' 知らないイベント ' + e.type);
    const types = x.events.map((e) => e.type);
    if (x.action.type === 'chooseTeammates') deq(types.slice(0, 3), ['teammatesJoined', 'stageStarted', 'yearStarted']);
    if (x.action.type === 'chooseSchool') deq(types.slice(0, 2), ['stageStarted', 'yearStarted']);
    if (x.action.type === 'spin') assert.equal(types[0], 'spin');
    if (x.action.type === 'playTournament') assert.equal(types[0], 'tournament');
    if (x.action.type === 'draft') assert.equal(types[0], 'draft');
    // 段階の終わりの順番：milestone → （克服・ひらめき・継承）→ growthTypeRevealed → stageEnded
    const iEnd = types.indexOf('stageEnded');
    if (iEnd >= 0) {
      const iMile = types.indexOf('milestone');
      const endedStage = x.events[iEnd].stage;
      if (C.acquisition.milestoneStages.includes(endedStage)) {
        assert.ok(iMile >= 0 && iMile < iEnd, label + ' milestone は stageEnded の前');
      } else {
        assert.equal(iMile, -1, label + ' 社会人の終わりは節目ではない');
      }
      const iGrow = types.indexOf('growthTypeRevealed');
      if (iGrow >= 0) assert.ok(iMile < iGrow && iGrow < iEnd);
      for (let k = iMile + 1; iMile >= 0 && k < iEnd; k++) {
        assert.ok(['abilityLost', 'abilityGained', 'abilityMissed', 'growthTypeRevealed'].includes(types[k]), label + ' ' + types.join(','));
      }
      // 段階が終わったら、次はドラフトか進学先。M9：段階の途中で終わる（戦力外・途中のドラフトのあとの引退）ときは gameEnded だけが続く
      assert.ok(['draft', 'school', 'result'].includes(x.after.phase));
      if (x.after.phase === 'result') {
        assert.equal(iEnd, types.length - 2, label + ' 途中で終わる段階の stageEnded の後ろは gameEnded だけ');
        assert.equal(types[types.length - 1], 'gameEnded');
        assert.ok(x.after.career.year < C.timeline.stages[x.after.career.stage].spins, label + ' 段階の途中');
      } else assert.equal(iEnd, types.length - 1, '段階の終わりの後ろにイベントはない');
    }
    // 大会で止まるのはレギュラーかベンチ入りで出られる年だけ（M9）
    if (x.after.phase === 'tournament') {
      const c = x.after.career;
      assert.ok(['regular', 'bench'].includes(c.role), label + ' role ' + c.role);
      assert.equal(c.regular, c.role === 'regular');
      assert.ok(C.timeline.stages[c.stage].tournamentYears.includes(c.year));
      assert.ok(c.year >= Dopa.core.school.tournamentFromYear(c.school.type, c.stage));
      // M15（Y2、D-168 (1)）：小1〜小5（benchTournamentFromYear より前）の大会はレギュラーだけ
      const benchFrom = Dopa.core.school.benchTournamentFromYear(c.school.type);
      if (benchFrom !== null && c.year < benchFrom) assert.equal(c.role, 'regular', label + ' 小1〜小5の大会はレギュラーだけ');
      deq(x.after.pending, Object.assign({ type: 'playTournament', stage: c.stage, year: c.year }, Dopa.core.tournament.names(c.stage), { role: c.role }));
    }
    if (x.after.phase === 'draft') {
      const c = x.after.career;
      const sd = C.timeline.stages[c.stage];
      assert.ok(sd.draftYears.includes(c.year), label + ' ドラフトの年');
      deq(x.after.pending, { type: 'draft', kind: sd.draft, age: Dopa.core.draft.ageAt(c.stage, c.year), year: c.year, final: c.year === sd.spins });
    }
    if (x.after.phase === 'school') {
      const p = x.after.pending;
      // M15（Y3、D-169）：候補はいつも4種類すべて（普通・急成長新設・無名・強豪の順）
      deq(p.offers.map((o) => o.school.type), ['public', 'rising', 'poor', 'elite']);
      deq(p.offers.map((o) => o.index), [0, 1, 2, 3]);
      for (const o of p.offers) assert.equal(o.school.stage, p.stage);
    }
  }
  // 年表：段階の並び、スピン数（12〜18）
  // M9：社会人は段階の途中で終わることがある（3・4年目の入団・引退、戦力外）。並びは最後の段階で決まり、
  // ending.route は最後に受けたドラフト（社会人の最初のドラフトの前に戦力外なら高校のドラフト）
  const career = final.career;
  const path = career.stages.map((r) => r.stage);
  const ending = final.ending;
  const route = ending.route;
  deq(path, STAGE_PATHS[career.stage], label + ' 段階の並び ' + path.join('→'));
  const lastStage = career.stages[career.stages.length - 1];
  const lastSpins = C.timeline.stages[career.stage].spins;
  const midEnd = career.year < lastSpins;
  if (midEnd) assert.ok(career.stage.startsWith('work'), label + ' 途中で終わるのは社会人だけ');
  assert.equal(career.spin, spinsOf(path) - lastSpins + career.year, label);
  assert.ok(career.spin >= C.timeline.minSpins && career.spin <= C.timeline.maxSpins);
  const allEvents = log.steps.flatMap((x) => x.events);
  assert.equal(allEvents.filter((e) => e.type === 'spin').length, career.spin, 'スピンの回数');
  assert.equal(allEvents.filter((e) => e.type === 'yearStarted').length, career.spin);
  assert.equal(allEvents.filter((e) => e.type === 'stageStarted').length, path.length);
  // 段階の途中の入団は stageEnded を出さない（docs/api.md 7節）
  const midJoin = midEnd && ending.type === 'joined';
  assert.equal(allEvents.filter((e) => e.type === 'stageEnded').length, path.length - (midJoin ? 1 : 0));
  assert.equal(allEvents.filter((e) => e.type === 'gameEnded').length, 1);
  assert.equal(allEvents.filter((e) => e.type === 'growthTypeRevealed').length, 1);
  assert.equal(final.player.growthTypeRevealed, true);
  // 段階の記録：年の数、通算の年、レギュラーの学年、最高成績
  let spin = 0;
  for (const r of career.stages) {
    const n = r === lastStage ? career.year : C.timeline.stages[r.stage].spins;
    assert.equal(r.years.length, n);
    r.years.forEach((y, i) => {
      spin++;
      assert.equal(y.year, i + 1);
      assert.equal(y.spin, spin);
    });
    const firstRegular = r.years.findIndex((y) => y.regular);
    assert.equal(r.regularYear, firstRegular < 0 ? null : firstRegular + 1, label + ' regularYear');
    const tiers = r.years.map((y) => y.tier).filter((t) => t !== null);
    assert.equal(r.bestTier, tiers.length ? Math.max(...tiers) : -1);
    for (const y of r.years) {
      assert.ok(['regular', 'bench', 'out'].includes(y.role), label + ' role');
      assert.equal(y.regular, y.role === 'regular');
      if (y.tier !== null) assert.ok(y.role === 'regular' || y.role === 'bench');
    }
    if (r === lastStage && midJoin) assert.equal(r.tournamentScout, null, '途中の入団の段階は確定しない');
    else assert.equal(r.tournamentScout, Dopa.core.tournament.stageScout({ bestTier: r.bestTier, schoolType: r.school.type, years: r.years }));
    const releasedBeforeDraft = r === lastStage && ending.reason === 'released' && r.draft === null;
    assert.equal(r.draft === null, !C.timeline.stages[r.stage].draft || releasedBeforeDraft);
    // どのドラフトも選択（decision）が決まっている（M6）
    if (r.draft) assert.ok(['join', 'refuse', 'retire', 'continue'].includes(r.draft.decision), label + ' decision');
  }
  // ドラフトと進路（M6、D-054）：高校・大学は draftChoice で止まり、社会人は自動
  const drafts = log.steps.filter((x) => x.action.type === 'draft');
  for (const x of drafts) {
    const d = x.events[0];
    if (Dopa.core.draft.hasChoice(d.kind)) {
      deq(x.events.map((e) => e.type), ['draft'], label);
      assert.equal(x.after.phase, 'draftChoice');
      assert.deepEqual(json(x.after.pending.options), d.drafted ? ['join', 'refuse'] : ['retire', 'continue']);
    } else {
      const types = x.events.map((e) => e.type);
      if (d.drafted) deq(types, ['draft', 'draftDecision', 'draftBonus', 'gameEnded'], label);
      else if (x.before.pending.final) deq(types, ['draft', 'draftDecision', 'gameEnded'], label);
      else {
        // M9：途中の指名漏れ → 戦力外の判定。残れば続けるかの選択、戦力外なら自動で引退
        const rc = x.events[1];
        assert.equal(rc.type, 'releaseCheck');
        if (rc.released) deq(types, ['draft', 'releaseCheck', 'draftDecision', 'stageEnded', 'gameEnded'], label);
        else {
          deq(types, ['draft', 'releaseCheck'], label);
          assert.equal(x.after.phase, 'draftChoice');
          deq(x.after.pending.options, ['retire', 'continue']);
          assert.equal(x.after.pending.nextRoute, null);
          continue;
        }
      }
      const dd = x.events.find((e) => e.type === 'draftDecision');
      assert.equal(dd.auto, true);
      assert.equal(dd.choice, d.drafted ? 'join' : 'retire');
    }
  }
  for (const x of log.steps.filter((y) => y.action.type === 'decideDraft')) {
    const types = x.events.map((e) => e.type);
    const choice = x.action.choice;
    const expect = { join: ['draftDecision', 'draftBonus', 'gameEnded'], retire: ['draftDecision', 'gameEnded'], refuse: ['draftDecision', 'routeDecided'], continue: ['draftDecision', 'routeDecided'] };
    assert.equal(x.events[0].auto, false);
    if (x.before.pending.nextRoute === null) {
      // M9：高卒社会人の3・4年目の指名漏れのあと。続けるなら同じ段階の次の年、やめるなら段階を閉じて引退
      if (choice === 'continue') {
        deq(types.slice(0, 2), ['draftDecision', 'yearStarted'], label);
        assert.equal(x.after.career.year, x.before.career.year + 1);
        assert.equal(x.after.career.stage, x.before.career.stage);
      } else deq(types, ['draftDecision', 'stageEnded', 'gameEnded'], label);
      continue;
    }
    deq(types, expect[choice], label + ' ' + choice);
    if (choice === 'refuse' || choice === 'continue') {
      const next = x.events[1];
      assert.equal(next.reason, choice === 'refuse' ? 'refused' : 'undrafted');
      if (next.from === 'high') assert.equal(next.next, next.overall >= C.draft.universityThreshold ? 'university' : 'workHigh');
      else assert.equal(next.next, 'workUniv');
      assert.ok(Math.abs(next.overall - Dopa.core.draft.overall(x.before.player.stats)) < 1e-9);
      assert.equal(x.after.phase, 'school');
    }
  }
  // 結果：入団なら SavedPlayer、引退なら保存しない（D-053）
  const lastDraft = career.stages.filter((r) => r.draft).map((r) => r.draft).pop();
  const ended = allEvents.find((e) => e.type === 'gameEnded');
  assert.equal(ending.stage, career.stage);
  assert.equal(ending.route, lastDraft.kind);
  assert.equal(ending.draftAge, lastDraft.age);
  assert.equal(ended.reason, ending.reason);
  deq(ended.release, ending.release);
  assert.ok(Math.abs(ending.overall - Dopa.core.draft.overall(final.player.stats)) < 1e-9);
  deq(ending.refused, career.stages.filter((r) => r.draft && r.draft.decision === 'refuse').map((r) => ({ kind: r.draft.kind, rank: r.draft.rank })));
  if (ending.type === 'retired') {
    assert.equal(final.result, null, label + ' 引退は保存しない');
    assert.equal(E.toSavedPlayer(final), null);
    assert.ok(['quit', 'lastDraft', 'released'].includes(ending.reason), label + ' reason');
    if (ending.reason === 'released') {
      assert.equal(ending.release.released, true);
      assert.ok(ending.release.overall < ending.release.threshold);
      assert.equal(ending.release.stage, career.stage);
      assert.equal(ending.release.year, career.year);
    } else assert.equal(ending.release, null);
    if (lastStage.draft) {
      assert.equal(lastDraft.drafted, false);
      assert.equal(lastDraft.decision, 'retire');
    }
    deq(ended, { type: 'gameEnded', ending: 'retired', saved: false, route, drafted: false, draftRank: null, reason: ending.reason, release: ending.release });
    deq([ending.saved, ending.drafted, ending.draftRank, ending.joinBonus], [false, false, null, null]);
    return;
  }
  const saved = final.result;
  deq(saved, E.toSavedPlayer(final));
  const added = Dopa.save.addPlayer(Dopa.save.emptyStore(), saved);
  deq(added.store.players[0], saved, '保存データとしてそのまま読める');
  assert.equal(saved.mode, mode);
  assert.equal(saved.kind, kind);
  assert.equal(saved.career.length, path.length);
  assert.equal(saved.drafted, true);
  assert.ok(!('team' in saved));
  assert.equal(saved.route, lastDraft.kind);
  assert.equal(saved.draftRank, lastDraft.rank);
  assert.equal(lastDraft.decision, 'join');
  deq(ended, { type: 'gameEnded', ending: 'joined', saved: true, route: saved.route, drafted: true, draftRank: saved.draftRank, reason: 'joined', release: null });
  deq([ending.type, ending.saved, ending.drafted, ending.draftRank, ending.joinBonus], ['joined', true, true, saved.draftRank, C.draft.joinBonusByRank[saved.draftRank - 1]]);
}

test('1プレイを操作だけで最後まで：多数のシード × 3モード × 投手・野手で、局面・能力・年表・ルート・保存データが正しい', () => {
  const routes = {};
  let genius = 0;
  for (const mode of MODES) {
    for (const kind of ['batter', 'pitcher']) {
      for (let i = 0; i < 100; i++) {
        const seed = 1000 + i * 17;
        const position = kind === 'pitcher' ? 'pitcher' : POSITIONS[1 + (i % (POSITIONS.length - 1))];
        const log = playLog({ seed, mode, position, policy: i % 2 ? 'random' : 'smart' });
        checkPlay(log, mode, kind);
        const key = log.state.ending.type + ':' + log.state.ending.route;
        routes[key] = (routes[key] || 0) + 1;
        if (log.state.ending.refused.length > 0) routes.refused = (routes.refused || 0) + 1;
        if (log.state.player.genius) genius++;
      }
    }
  }
  // どのルートも出る（入団：高卒・大卒・高卒社会人・大卒社会人、引退：社会人2種と、random で高校・大学でやめる）。拒否も出る
  for (const k of ['joined:high', 'joined:university', 'joined:workHigh', 'joined:workUniv', 'retired:workHigh', 'retired:workUniv', 'retired:high', 'retired:university', 'refused']) {
    assert.ok(routes[k] > 0, k + ' が一度も出ない: ' + JSON.stringify(routes));
  }
  assert.ok(genius > 0);
});

test('1プレイ：チームメイトを連れていくと、継承が起き、保存データにチームメイトと受け継いだものが残る', () => {
  const mate = makeSaved(C, { id: 'pmate01', name: '先輩', position: 'short', abilities: ['bigStage', 'practiceDemon', 'zoneBody', 'talent:power'] });
  const mates = [mate, Object.assign({}, mate, { id: 'pmate02' }), Object.assign({}, mate, { id: 'pmate03' })];
  let inherits = 0;
  for (let i = 0; i < 40; i++) {
    const log = playLog({ seed: 500 + i, teammates: mates, position: 'short' });
    checkPlay(log, 'normal', 'batter');
    const st = log.state;
    assert.equal(st.teammates.length, 3);
    const gained = log.steps.flatMap((x) => x.events).filter((e) => e.type === 'abilityGained' && e.source === 'inherit');
    inherits += gained.length;
    for (const g of gained) {
      assert.ok(['pmate01', 'pmate02', 'pmate03'].includes(g.from.id));
      assert.equal(g.from.name, '先輩');
      assert.ok(C.acquisition.milestoneStages.includes(g.ability.stage));
      const t = st.teammates.find((x) => x.id === g.from.id);
      assert.equal(t.inherited, g.ability.id);
    }
    if (st.result) deq(st.result.teammates, st.teammates.map((t) => ({ id: t.id, name: t.name, evalRank: t.eval.rank, inherited: t.inherited })));
    // M8（D-068）：相性をかけたあとの合計（遊撃手どうしなので同じポジション。B評価 3% × 1.5 × 3人 = 13.5%）
    assert.ok(Math.abs(st.teammateBonus - E.teammateBonusTotalFor(st.player, mates)) < 1e-12);
    assert.ok(Math.abs(st.teammateBonus - 0.135) < 1e-12);
  }
  assert.ok(inherits > 0, '40人のうち誰も受け継がないことはまずない');
});

// ---------------------------------------------------------------------------
// 再現性と純粋さ
// ---------------------------------------------------------------------------

test('再現性：同じシードと同じ行動なら、同じ state と events', () => {
  for (const mode of MODES) {
    const a = playLog({ seed: 4242, mode });
    const b = playLog({ seed: 4242, mode });
    deq(a.steps.map((x) => [x.action, x.events]), b.steps.map((x) => [x.action, x.events]));
    deq(a.state, b.state);
  }
  const c = playLog({ seed: 4243 });
  assert.notDeepEqual(json(c.state.player.stats), json(playLog({ seed: 4242 }).state.player.stats));
});

test('JSON で写した state から続けても同じ結果になる（途中のどの局面からでも）', () => {
  const base = playLog({ seed: 99, mode: 'easy' });
  for (let k = 0; k < base.steps.length; k += 3) {
    let st = JSON.parse(JSON.stringify(base.steps[k].before));
    const events = [];
    for (let j = k; j < base.steps.length; j++) {
      const r = E.step(st, base.steps[j].action);
      events.push(r.events);
      st = JSON.parse(JSON.stringify(r.state));
    }
    deq(st, base.state, k + ' 手目から');
    deq(events, base.steps.slice(k).map((x) => x.events));
  }
});

test('純粋さ：step は渡した state を書き換えない（凍結した state でも動く）', () => {
  let { state } = E.newGame({ seed: 31 });
  while (state.phase !== 'result') {
    deepFreeze(state);
    const before = JSON.stringify(state);
    const r = E.step(state, SIM.autoAction(state, {}));
    assert.equal(JSON.stringify(state), before);
    assert.notEqual(r.state, state);
    state = r.state;
  }
});

test('playOne（写しを1回だけ作って進める）は、step を1回ずつ呼んだ結果と同じ', () => {
  for (const mode of MODES) {
    for (let i = 0; i < 10; i++) {
      const opts = { seed: 70 + i, mode, policy: i % 2 ? 'random' : 'smart', teammateBonus: i % 3 ? 0.09 : undefined };
      deq(SIM.playOne(opts).state, playLog(opts).state);
    }
  }
});

// ---------------------------------------------------------------------------
// 局面ごとのイベント
// ---------------------------------------------------------------------------

test('行動ごとの events（7節の例）：chooseMode・createPlayer・chooseTeammates', () => {
  let { state } = E.newGame({ seed: 8 });
  let r = E.step(state, { type: 'chooseMode', mode: 'veryEasy' });
  deq(r.events, [{ type: 'modeChosen', mode: 'veryEasy' }]);
  deq(r.state.pending, { type: 'createPlayer', positions: POSITIONS, nameMaxLength: 8, canBack: true });
  r = E.step(r.state, { type: 'createPlayer', name: 'ドパ', position: 'catcher' });
  assert.equal(r.events[0].type, 'playerCreated');
  deq(r.events[0].player, r.state.player);
  assert.equal(r.events.filter((e) => e.type === 'geniusRevealed').length, r.state.player.genius ? 1 : 0);
  assert.equal(r.events.filter((e) => e.type === 'abilityGained').length, r.state.player.abilities.length);
  // M14（T-1401、X3）：rerollsLeft・rerollsMax（docs/api.md 18.2）。M16（T-1601、Q1）：上限なしなら null、rerolls・canReroll
  deq(r.state.pending, { type: 'chooseTeammates', max: 3, canBack: true, rerollsLeft: null, rerollsMax: null, rerolls: 0, canReroll: true });
  r = E.step(r.state, { type: 'chooseTeammates', teammates: [] });
  deq(r.events[0], { type: 'teammatesJoined', teammates: [], bonusTotal: 0 });
  const ss = r.events[1];
  assert.equal(ss.type, 'stageStarted');
  assert.equal(ss.stage, 'elementary');
  assert.equal(ss.school.type, 'kids');
  assert.equal(ss.school.label, C.schools.types.kids.label);
  deq(r.events[2], { type: 'yearStarted', stage: 'elementary', year: 1, spin: 1, grade: '小1' });
  // M9（D-074）：小学の少年野球チームでも立場を判定する（基準 regularBase.elementary、レギュラーは卒業まで外れない）
  const rc = r.events.find((e) => e.type === 'regularCheck');
  assert.ok(rc, '小学でも regularCheck を出す');
  assert.equal(rc.guaranteed, false);
  assert.ok(['regular', 'bench', 'out'].includes(rc.role));
  assert.equal(r.state.career.role, rc.role);
  assert.equal(r.state.career.regular, rc.role === 'regular');
  assert.equal(r.state.career.stages[0].regularYear, rc.role === 'regular' ? 1 : null);
  assert.equal(r.state.phase, 'spin');
  deq(r.state.career.school, ss.school);
});

// M15（Y2、D-168 (1)）：小学の大会はレギュラーなら小1から毎年。小1〜小5でレギュラーでない年は大会がない扱い
// （tournamentSkipped を出さずに次の年へ）。小6はベンチ入りも出て、ベンチ外は tournamentSkipped（notRegular）
test('小学：小1〜小5はレギュラーの年だけ大会（ベンチ入り・ベンチ外は大会なしで次の年へ）、小6はベンチ入りも大会、終わったら中学の進学先', () => {
  const seen = { regular: 0, notRegular: 0, bench6: 0, out6: 0, ended: 0 };
  for (let seed = 1; seed <= 400; seed++) {
    let st = stateAt(seed, 'spin');
    for (let y = 1; y <= 6; y++) {
      assert.equal(st.career.stage, 'elementary');
      assert.equal(st.career.year, y);
      const role = st.career.role;
      const r = E.step(st, { type: 'spin' });
      const types = r.events.map((e) => e.type);
      const label = 'seed ' + seed + ' 小' + y + ' ' + role;
      if (y < 6) {
        if (role === 'regular') {
          seen.regular++;
          assert.equal(r.state.phase, 'tournament', label);
          assert.equal(r.state.pending.localName, C.tournament.names.elementary.local);
          assert.equal(r.state.pending.year, y);
          const t = E.step(r.state, { type: 'playTournament' });
          assert.equal(t.events[0].type, 'tournament', label);
          assert.equal(t.events[0].stage, 'elementary');
          assert.equal(t.events[0].role, 'regular');
          assert.equal(t.state.career.year, y + 1, label);
          assert.equal(t.state.phase, 'spin');
          st = t.state;
        } else {
          seen.notRegular++;
          deq(types.filter((x) => x === 'spin' || x === 'yearStarted' || x === 'tournamentSkipped'), ['spin', 'yearStarted'], label);
          assert.equal(r.state.career.year, y + 1, label);
          st = r.state;
        }
        continue;
      }
      if (role === 'out') {
        seen.out6++;
        assert.ok(types.includes('tournamentSkipped'), label);
        assert.equal(r.events.find((e) => e.type === 'tournamentSkipped').reason, 'notRegular');
        assert.equal(r.state.phase, 'school');
        break;
      }
      if (role === 'bench') seen.bench6++;
      assert.equal(r.state.phase, 'tournament', label);
      assert.equal(r.state.pending.role, role);
      const t = E.step(r.state, { type: 'playTournament' });
      assert.equal(t.events[0].type, 'tournament');
      assert.equal(t.state.phase, 'school');
      assert.equal(t.state.pending.stage, 'junior');
      const done = t.events.map((e) => e.type);
      assert.ok(done.includes('milestone'));
      assert.equal(done[done.length - 1], 'stageEnded');
      assert.ok(!done.includes('growthTypeRevealed'), '成長型は中学の終わりに分かる');
      seen.ended++;
    }
  }
  assert.ok(seen.regular > 50 && seen.notRegular > 50 && seen.bench6 > 5 && seen.ended > 300, JSON.stringify(seen));
});

test('大会の年に出られない：控え（notRegular）と新設の1・2年（notYet）は tournamentSkipped を出して次の年へ', () => {
  const seen = { notRegular: 0, notYet: 0 };
  for (let i = 0; i < 40 && (seen.notRegular === 0 || seen.notYet === 0); i++) {
    const log = playLog({ seed: 2000 + i, forcedSchools: { junior: i % 2 ? 'rising' : 'elite', high: 'rising' } });
    for (const x of log.steps) {
      const sk = x.events.find((e) => e.type === 'tournamentSkipped');
      if (!sk) continue;
      seen[sk.reason]++;
      const c = x.before.career;
      if (sk.reason === 'notYet') {
        assert.equal(c.school.type, 'rising');
        assert.ok(c.year < 3);
      } else assert.equal(c.regular, false);
      assert.notEqual(x.after.phase, 'tournament');
    }
  }
  assert.ok(seen.notRegular > 0 && seen.notYet > 0, JSON.stringify(seen));
});

test('高3・大学4年の節目の抽選はドラフトの前（D-026）：draft の局面に入った時点で milestone は済んでいる', () => {
  for (let i = 0; i < 30; i++) {
    const log = playLog({ seed: 3000 + i });
    for (const x of log.steps) {
      if (x.after.phase !== 'draft') continue;
      // M9：高卒社会人の3・4年目のドラフト（final: false）は段階の途中なので、stageEnded も節目もない
      if (x.after.pending.final === false) {
        assert.ok(!x.events.some((e) => e.type === 'stageEnded' || e.type === 'milestone'), '途中のドラフト');
        continue;
      }
      const types = x.events.map((e) => e.type);
      if (['high', 'university'].includes(x.after.career.stage)) assert.ok(types.includes('milestone'));
      else assert.ok(!types.includes('milestone'), '社会人の終わりは節目ではない');
      assert.equal(types[types.length - 1], 'stageEnded');
    }
  }
});

test('ドパゾーンは段階をまたいで続き、最長3年。zone の years と state の zoneYears が合う', () => {
  // 段階をまたいだ回数（前の段階の最後の年がゾーン中で、次の段階の1年目に continue / end の判定が出た）
  const crossed = { continue: 0, end: 0 };
  for (let i = 0; i < 40; i++) {
    const log = playLog({ seed: 4000 + i, mode: 'veryEasy' });
    for (const x of log.steps) {
      // 進学先を選んで次の段階に入る行動（D-033：ゾーンは段階をまたいで続く。参照シミュレーションと同じ）
      if (x.action.type === 'chooseSchool' && x.before.career.zoneYears > 0) {
        const prev = x.before.career.zoneYears;
        assert.equal(x.after.career.stage, x.before.pending.stage, '次の段階に入った');
        assert.equal(x.after.career.year, 1);
        const zs = x.events.filter((ev) => ev.type === 'zone' && ev.cause !== 'jackpot');
        // 新しい段階の1年目は「入る」判定ではなく、前の段階から続くゾーンの「続く / 終わる」判定になる
        assert.equal(zs.length, 1, '1年目の年の始めにゾーンの判定が1つ');
        assert.ok(zs[0].status === 'continue' || zs[0].status === 'end', '前の段階のゾーンを引き継ぐ: ' + zs[0].status);
        if (zs[0].status === 'continue') {
          assert.equal(zs[0].years, prev + 1);
          assert.ok(prev < C.zone.maxYears);
          assert.equal(x.after.career.zoneYears, prev + 1);
        }
        crossed[zs[0].status]++;
      }
    }
    for (const x of log.steps) {
      for (const e of x.events.filter((ev) => ev.type === 'zone')) {
        assert.ok(e.years >= 0 && e.years <= C.zone.maxYears);
        if (e.status === 'end') assert.equal(e.years, 0);
      }
      if (x.after.career) {
        assert.ok(x.after.career.zoneYears >= 0 && x.after.career.zoneYears <= C.zone.maxYears);
        const zs = x.events.filter((ev) => ev.type === 'zone');
        if (zs.length && x.after.phase === 'spin') assert.equal(x.after.career.zoneYears, zs[zs.length - 1].years);
      }
      const sp = x.events.find((e) => e.type === 'spin');
      if (sp) assert.equal(sp.zone, x.before.career.zoneYears > 0);
    }
  }
  assert.ok(crossed.continue > 0, '段階をまたいで続いた例がある: ' + JSON.stringify(crossed));
  assert.ok(crossed.end > 0, '段階をまたいだ1年目に終わった例がある: ' + JSON.stringify(crossed));
});

test('貧乏校：毎年 poorLuck を出し、その年の倍率がスピンにかかる', () => {
  let seen = 0;
  for (let i = 0; i < 10; i++) {
    const log = playLog({ seed: 5000 + i, forcedSchools: { junior: 'poor', high: 'poor', university: 'poor', workHigh: 'poor', workUniv: 'poor' } });
    for (const x of log.steps) {
      if (x.action.type !== 'spin' || x.before.career.school.type !== 'poor') continue;
      const luck = C.schools.poorLuck.find((l) => l.id === x.before.career.luck);
      assert.ok(luck);
      assert.equal(x.events[0].multParts.school, luck.growthMult);
      seen++;
    }
  }
  assert.ok(seen > 0);
});

test('Dopa.engine の補助関数は core の規則とつながっている', () => {
  const st = stateAt(13, 'draft');
  deq(E.scoutBreakdown(st), Dopa.core.draft.scoutBreakdownOfState(st));
  const sb = E.scoutBreakdown(st);
  assert.ok(Math.abs(E.draftChance(sb.total, 'high', 'normal') - Dopa.core.draft.chance(sb.total, 'high', 'normal')) < 1e-15);
  assert.equal(E.regularChance(40, 'public', 'high'), Dopa.core.school.regularChance(40, 'public', 'high'));
  assert.equal(E.regularChance(10, 'rising', 'high'), 1);
  const s = makeSaved(C);
  deq(E.teammateEval(s), Dopa.core.teammates.evalOf(s));
  assert.equal(E.teammateBonusTotal([s, s, s]), Dopa.core.teammates.bonusTotal([s, s, s]));
  const me = { kind: 'batter', position: 'short' };
  deq(E.teammateMatch(me, s), Dopa.core.teammates.matchOf(me, s));
  assert.equal(E.teammateBonusTotalFor(me, [s]), Dopa.core.teammates.bonusTotalFor(me, [s]));
  assert.equal(E.kind, 'real');
});
