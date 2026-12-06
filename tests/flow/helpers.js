'use strict';
// 通しプレイの自動テスト（T-108 の検証で作り始めた。T-304 の前段）の道具。
// エンジンとは別の乱数（xorshift）で「ランダムな操作」を作り、1プレイを最後まで進めながら
// 各 step ごとに不変の性質を調べる。違反は例外（assert）で報告する。
// M6（D-053〜D-058）：ドラフトのあとに選択（draftChoice 局面、decideDraft の行動）があり、入団したときだけ保存する。
// random の方針は、ドラフトのあとの選択もテスト側の乱数で選ぶ（入団・拒否・やめる・進むの4通りすべてを通る）。
const assert = require('node:assert/strict');
const { loadEngine } = require('../engine/helpers/load-engine.js');

// テスト用の乱数（エンジンの乱数とは別）。seed から決まる
function makeRand(seed) {
  let x = (seed * 2654435761 + 12345) >>> 0 || 1;
  const next = () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
  return { next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: (a) => a[Math.floor(next() * a.length)] };
}

// phase と pending.type の対応（docs/api.md 6節）
const PENDING_OF_PHASE = {
  mode: 'chooseMode', create: 'createPlayer', teammates: 'chooseTeammates', school: 'chooseSchool',
  spin: 'spin', tournament: 'playTournament', draft: 'draft', draftChoice: 'decideDraft',
};

// 1回の行動の events の並び（docs/api.md 7節）。type を空白でつないだ文字列に当てる
const YEAR_START = 'yearStarted( regularCheck)?( zone)?( poorLuck)?( zone)?';
const GAINS = '( abilityGained| abilityMissed)*';
const STAGE_END = '( milestone( abilityLost)*( abilityGained| abilityMissed)*)?( growthTypeRevealed)?( stageEnded)';
const GRAMMAR = {
  chooseMode: '^modeChosen$',
  createPlayer: '^playerCreated( geniusRevealed)?( abilityGained)*$',
  chooseTeammates: '^teammatesJoined stageStarted ' + YEAR_START + '$',
  chooseSchool: '^stageStarted ' + YEAR_START + '$',
  // spin：大会のある年は spin と能力の獲得で止まる。ないときは出られない通知と年の終わり
  spin: '^spin' + GAINS + '( tournamentSkipped)?( ' + YEAR_START + '|' + STAGE_END + ')?$',
  playTournament: '^tournament( ' + YEAR_START + '|' + STAGE_END + ')?$',
  // draft：高校・大学は draft だけで draftChoice に止まる。社会人は選択なしで、続けて自動の選択（draftDecision）と終わり
  draft: '^draft( draftDecision( draftBonus)? gameEnded)?$',
  // decideDraft：入団（伸びて終わる）/ やめる（終わる）/ 進む・拒否（次の進路）
  decideDraft: '^draftDecision( draftBonus gameEnded| gameEnded| routeDecided)$',
  // back（M8、D-070）：1つ前の局面に戻るだけ（events は wentBack の1つ）
  back: '^wentBack$',
};

function typesOf(events) {
  return events.map((e) => e.type).join(' ');
}

const KNOWN_EVENTS = new Set([
  'modeChosen', 'playerCreated', 'geniusRevealed', 'abilityGained', 'abilityMissed', 'abilityLost', 'teammatesJoined',
  'stageStarted', 'yearStarted', 'regularCheck', 'zone', 'poorLuck', 'spin', 'tournamentSkipped', 'tournament', 'milestone',
  'growthTypeRevealed', 'stageEnded', 'draft', 'draftDecision', 'draftBonus', 'routeDecided', 'gameEnded', 'wentBack',
]);

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

const json = (v) => JSON.parse(JSON.stringify(v));

// NaN・Infinity・undefined・関数・循環参照・Date などの入っていない「素の JSON の値」か調べる
function assertPlain(v, path, seen) {
  const where = path || '$';
  const stack = seen || [];
  if (v === null) return;
  const t = typeof v;
  if (t === 'number') return assert.ok(Number.isFinite(v), where + ' が有限でない: ' + v);
  if (t === 'string' || t === 'boolean') return;
  assert.ok(t === 'object', where + ' が ' + t);
  assert.ok(!stack.includes(v), where + ' が循環');
  const proto = Object.getPrototypeOf(v);
  assert.ok(proto === null || Array.isArray(v) || Object.getPrototypeOf(proto) === null || proto.constructor.name === 'Object', where + ' が素のオブジェクトでない');
  stack.push(v);
  for (const k of Object.keys(v)) assertPlain(v[k], where + '.' + k, stack);
  stack.pop();
}

// 状態の上限（モードごとの能力の上限。docs/game-design.md の難易度モードの表）
const MODE_CAPS = { normal: 100, easy: 85, veryEasy: 75 };

// 指名順位（docs/game-design.md 進路とドラフト ＞ 指名順位の表。D-055）：margin = スカウト評価 − 指名ライン。
// 設定の表とは別に、企画書の値をここに書いて照らす（育成はなく、−3 未満でも6位）
function expectedRank(margin) {
  if (margin >= 8) return 1;
  if (margin >= 5) return 2;
  if (margin >= 3) return 3;
  if (margin >= 1) return 4;
  if (margin >= -1) return 5;
  return 6;
}

// 入団時の伸びの量（docs/game-design.md 指名されたときの伸び。D-056）。添字は順位 − 1
const JOIN_BONUS = [3, 2, 2, 1, 1, 1];
const HIGH_STAT = 80; // 80以上は伸びが半分（伸ばす前の値で判定）

// 入団時の伸び（draftBonus）：能力ごとに、量×モードの成長の補正 → 80以上は半分（伸びしろ無限は除く）→ モードの上限、を
// この関数で別に計算して、エンジンの値と照らす。拒否・引退では出ないことも確かめる
function assertBonus(Dopa, before, action, after, events, e) {
  const C = Dopa.config;
  const dd = events.find((x) => x.type === 'draftDecision');
  assert.ok(dd && dd.choice === 'join', 'draftBonus は入団のときだけ');
  assert.equal(e.rank, dd.rank);
  assert.equal(e.amount, JOIN_BONUS[dd.rank - 1], '入団時の伸びの量（順位 ' + dd.rank + '）');
  const mode = before.mode;
  const mult = C.modes[mode].growthMult;
  assert.ok(Math.abs(e.mult - mult) < 1e-12, 'モードの成長の補正がかかる（チームメイト・成長型は除く）');
  assert.ok(Math.abs(e.growth - e.amount * mult) < 1e-9);
  // 選択の画面の目安（pending.joinGrowth）・draftBonus の growth・ending.joinGrowth は同じ値（D-059）
  // （社会人のドラフトは選択なしで自動の入団なので、選ぶ前の pending（decideDraft）がない）
  if (before.pending && before.pending.type === 'decideDraft') assert.ok(Math.abs(before.pending.joinGrowth - e.growth) < 1e-12, '選ぶ前の pending.joinGrowth と draftBonus の growth');
  assert.ok(after.ending && Math.abs(after.ending.joinGrowth - e.growth) < 1e-12, 'ending.joinGrowth と draftBonus の growth');
  const limitless = before.player.abilities.some((a) => a.id === 'limitless');
  const cap = MODE_CAPS[mode];
  const stats = C.player.stats[before.player.kind];
  const halved = [];
  const capped = [];
  for (const k of stats) {
    const b = before.player.stats[k];
    let g = e.amount * mult;
    if (g > 0 && b >= HIGH_STAT && !limitless) { g /= 2; halved.push(k); }
    let a = b + g;
    if (g > 0 && a > cap) { a = Math.max(b, cap); capped.push(k); }
    assert.ok(Math.abs(e.gains[k] - (a - b)) < 1e-9, k + ' の伸び ' + e.gains[k] + ' / 期待 ' + (a - b));
    assert.ok(e.gains[k] >= 0 && e.gains[k] <= e.amount * mult + 1e-9, k + ' の伸びが量を超えた');
    assert.ok(Math.abs(after.player.stats[k] - a) < 1e-9, k + ' が state に反映されている');
    assert.ok(after.player.stats[k] <= cap + 1e-9, k + ' がモードの上限を超えた');
  }
  assert.equal(JSON.stringify(Object.keys(e.gains)), JSON.stringify(stats));
  assert.equal(JSON.stringify(e.halved), JSON.stringify(halved), '半減した能力');
  assert.equal(JSON.stringify(e.capped), JSON.stringify(capped), '上限で切れた能力');
  assert.ok(Math.abs(e.overallBefore - Dopa.view.overall(before.player.stats)) < 1e-9);
  assert.ok(Math.abs(e.overallAfter - Dopa.view.overall(after.player.stats)) < 1e-9);
  assert.ok(e.overallAfter >= e.overallBefore - 1e-12);
}

// 1プレイを最後まで進める。
//   opts：{ seed, mode, kind: 'pitcher'|'batter'|'any', policy: 'smart'|'random', teammates, freeze, beforeStep, onStep, choose }
//   choose(state)：ドラフトのあとの選択を決める（pending.options の1つ。undefined なら policy のとおり。
//   smart は指名なら入団・指名漏れなら進む、random はテスト側の乱数で options から1つ）
//   beforeStep(state, action)：engine.step を呼ぶ直前（state はまだ前の局面）。onStep(state, action, events)：呼んだ直後
// 戻り値：{ state, log: [{action, events}] , steps }
function playThrough(Dopa, opts) {
  const C = Dopa.config;
  const rand = makeRand(opts.seed + 7919);
  const policy = opts.policy || 'smart';
  const mode = opts.mode;
  const positions = Object.keys(C.player.positions).filter((p) => opts.kind === 'any' || !opts.kind || C.player.positions[p].kind === opts.kind);
  const position = rand.pick(positions);
  let { state, events } = Dopa.engine.newGame({ seed: opts.seed, now: 1000 + opts.seed });
  assert.equal(events.length, 0);
  const log = [];
  let steps = 0;
  const caps = MODE_CAPS;
  // 戻る（M8、D-070）：opts.back が true なら、始めるまでの局面で back をはさみ、戻った先がその局面に最初に来たときの state と
  // JSON で同じこと、同じ行動をもう一度送ると同じ state になること、mode と1年目以降は BAD_PHASE になることを確かめる
  const firstSeen = {}; // phase → その局面に最初に来たときの state（JSON）
  const doneWith = {}; // phase → その局面で最初に送った行動
  const backChecked = {};
  const detours = { back1: 0, back2: 0, modeAgain: 0, badPhase: 0, jsonCopy: 0 };
  while (state.phase !== 'result') {
    if (++steps > 200) throw new Error('終わらない: seed ' + opts.seed);
    assertState(Dopa, state, caps);
    if (opts.back) {
      if (!(state.phase in firstSeen)) firstSeen[state.phase] = JSON.stringify(state);
      state = backDetour(Dopa, state, rand, { firstSeen, doneWith, backChecked, detours, steps });
    }
    let action = Dopa.sim.autoAction(state, { policy, mode, position, teammates: opts.teammates || [] });
    if (state.pending.type === 'chooseSchool' && policy === 'random') action = { type: 'chooseSchool', index: rand.int(0, state.pending.offers.length - 1) };
    if (state.pending.type === 'chooseTeammates' && opts.teammates) action = { type: 'chooseTeammates', teammates: opts.teammates };
    if (state.pending.type === 'decideDraft') {
      const forced = opts.choose ? opts.choose(state) : undefined;
      if (forced !== undefined) action = { type: 'decideDraft', choice: forced };
      else if (policy === 'random') action = { type: 'decideDraft', choice: rand.pick(state.pending.options) };
      else assert.equal(action.choice, state.pending.drafted ? 'join' : 'continue', 'smart の自動の選択（指名なら入団、指名漏れなら進む）');
    }
    const before = JSON.stringify(state);
    if (opts.freeze) deepFreeze(state);
    if (opts.beforeStep) opts.beforeStep(state, action);
    let r = Dopa.engine.step(state, action);
    assert.equal(JSON.stringify(state), before, '入力の state が書き換わった');
    // 同じ入力なら同じ結果
    if (steps % 5 === 0) {
      const r2 = Dopa.engine.step(json(state), json(action));
      assert.equal(JSON.stringify(r2), JSON.stringify(r));
    }
    const t = typesOf(r.events);
    for (const e of r.events) {
      assert.ok(KNOWN_EVENTS.has(e.type), '知らない event ' + e.type);
      assertPlain(e, 'event ' + e.type);
    }
    // 特殊能力を得た段階と学年（作成時は stage: null、year: 0。ほかはその時の段階と学年）
    // 節目の抽選（ひらめき・継承）は、段階の最終年の終わりに行う。超特大の才は、スピンした年
    for (const e of r.events) {
      if (e.type !== 'abilityGained') continue;
      if (e.source === 'start') assert.ok(e.ability.stage === null && e.ability.year === 0);
      else {
        const c = state.career;
        assert.equal(e.ability.stage, c.stage, '特殊能力を得た段階 ' + e.source);
        assert.equal(e.ability.year, c.year, '特殊能力を得た学年 ' + e.source);
      }
    }
    // 大会の bestTier は、その段階のここまでの最高成績
    for (const e of r.events) {
      if (e.type !== 'tournament') continue;
      const rec = state.career.stages[state.career.stages.length - 1];
      assert.equal(e.bestTier, Math.max(rec.bestTier, e.tier), 'tournament.bestTier');
      assert.equal(e.stage, state.career.stage);
      assert.equal(e.year, state.career.year);
    }
    // 進学先カードの regularChance は、いまの総合での規則の値と同じ（docs/api.md 6節・9節）
    if (r.state.phase === 'school') {
      const ov = Dopa.view.overall(r.state.player.stats);
      for (const o of r.state.pending.offers) {
        if (o.school.type === 'public' || o.school.type === 'elite') {
          assert.equal(o.regularChance, Dopa.engine.regularChance(ov, o.school.type, r.state.pending.stage), '進学先の regularChance');
        }
      }
    }
    assert.match(t, new RegExp(GRAMMAR[action.type]), action.type + ' の events の並び: ' + t);
    assertEventsDetail(Dopa, state, action, r.state, r.events);
    // 特殊能力の増減が events と state で合う（得た・克服した）
    const owned = new Set((state.player ? state.player.abilities : []).map((a) => a.id));
    for (const e of r.events) {
      if (e.type === 'abilityGained') {
        assert.ok(!owned.has(e.ability.id), '持っている特殊能力をまた得た: ' + e.ability.id);
        owned.add(e.ability.id);
        assert.equal(e.ability.source, e.source);
      }
      if (e.type === 'abilityLost') {
        assert.ok(owned.has(e.abilityId), '持っていない特殊能力を失った');
        owned.delete(e.abilityId);
      }
    }
    if (r.state.player) {
      assert.equal(
        JSON.stringify([...owned].sort()),
        JSON.stringify(r.state.player.abilities.map((a) => a.id).sort()),
        '特殊能力の増減が events と state で食い違う'
      );
    }
    log.push({ action, events: r.events, phase: r.state.phase });
    if (opts.back && !(state.phase in doneWith)) doneWith[state.phase] = action;
    state = r.state;
    if (opts.onStep) opts.onStep(state, action, r.events);
  }
  assertState(Dopa, state, caps);
  return { state, log, steps, detours };
}

// 戻るの確認（M8）。state は、その局面に来たところ（まだ行動を送っていない）。戻って同じ行動をやり直し、
// 最初に来たときと同じ state に着いた形の state（＝そのまま続けてよい state）を返す
function backDetour(Dopa, state, rand, ctx) {
  const E = Dopa.engine;
  const { firstSeen, doneWith, backChecked, detours } = ctx;
  const codeOf = (fn) => {
    try { fn(); } catch (e) { return e.code || 'NOCODE:' + e.message; }
    return null;
  };
  const phase = state.phase;
  const canBack = phase === 'create' || phase === 'teammates';
  // 戻れる局面だけ pending.canBack が true、ほかは付かない。戻れない局面（mode と1年目以降）は back が BAD_PHASE で state が変わらない
  assert.equal(!!(state.pending && state.pending.canBack === true), canBack, 'pending.canBack（' + phase + '）');
  if (!canBack) {
    assert.ok(!(state.pending && 'canBack' in state.pending), phase + ' の pending に canBack が付いている');
    if (!backChecked[phase] || ctx.steps % 7 === 0) {
      backChecked[phase] = true;
      const before = JSON.stringify(state);
      assert.equal(codeOf(() => E.step(state, { type: 'back' })), 'BAD_PHASE', phase + ' の back は BAD_PHASE');
      assert.equal(JSON.stringify(state), before, 'BAD_PHASE で state が変わった');
      detours.badPhase++;
    }
    return state;
  }
  // 戻れる局面では、毎回ではなく乱数で選んだ回だけ確かめる
  const pick = rand.int(0, 3);
  if (pick === 0) return state;
  const here = JSON.stringify(state);
  const stepBack = (s, via) => {
    const before = JSON.stringify(s);
    const r = E.step(via === 'json' ? json(s) : s, { type: 'back' });
    assert.equal(JSON.stringify(s), before, 'back が入力の state を書き換えた');
    assert.equal(JSON.stringify(r.events.map((e) => e.type)), '["wentBack"]', 'back の events');
    assert.equal(r.events[0].from, s.phase);
    assert.equal(r.events[0].to, r.state.phase);
    assertPlain(r.state, 'back のあとの state');
    return r.state;
  };
  const redo = (s) => {
    const a = doneWith[s.phase];
    assert.ok(a, s.phase + ' で送った行動の記録がある');
    return E.step(s, a).state;
  };
  const prevPhase = phase === 'teammates' ? 'create' : 'mode';
  const via = pick === 3 ? 'json' : 'plain'; // JSON で写した state からも戻れる
  if (via === 'json') detours.jsonCopy++;
  let cur = stepBack(state, via);
  assert.equal(cur.phase, prevPhase, '戻った先の phase');
  assert.equal(JSON.stringify(cur), firstSeen[prevPhase], '戻った先が、その局面に最初に来たときと JSON で違う（' + prevPhase + '）');
  assert.equal(cur.pending.type, PENDING_OF_PHASE[prevPhase]);
  if (prevPhase === 'create') assert.equal(cur.player, null, '抽選の結果から戻ると、選手はまだいない');
  if (phase === 'teammates' && pick === 2) {
    // もう1つ戻って、モード選択まで
    cur = stepBack(cur, 'plain');
    assert.equal(cur.phase, 'mode');
    assert.equal(JSON.stringify(cur), firstSeen.mode);
    assert.equal(cur.mode, null, 'モード選択まで戻ると、モードは未選択');
    // モード選択からはこれ以上戻れない
    const before = JSON.stringify(cur);
    assert.equal(codeOf(() => E.step(cur, { type: 'back' })), 'BAD_PHASE');
    assert.equal(JSON.stringify(cur), before);
    detours.back2++;
    cur = redo(cur);
    assert.equal(JSON.stringify(cur), firstSeen.create, 'モードを選び直すと、create に最初に来たときと同じ state');
  } else if (phase === 'teammates') detours.back1++;
  else detours.modeAgain++;
  cur = redo(cur);
  assert.equal(JSON.stringify(cur), here, '戻ってから同じ入力でやり直すと、同じ state（JSON）');
  return cur;
}

// draftChoice の pending（docs/api.md 6節）：選択肢、進む先、総合、入団時の伸びの量
function assertChoicePending(Dopa, s) {
  const C = Dopa.config;
  const p = s.pending;
  const rec = s.career.stages[s.career.stages.length - 1];
  assert.ok(rec.draft, 'draftChoice のときは、いまの段階にドラフトの結果がある');
  assert.ok(p.kind === 'high' || p.kind === 'university', '社会人のドラフトは選択の局面にならない: ' + p.kind);
  assert.equal(p.kind, rec.draft.kind);
  assert.equal(p.drafted, rec.draft.drafted);
  assert.equal(p.rank, rec.draft.rank);
  assert.equal(rec.draft.decision, null, '選ぶまで decision は null');
  assert.equal(JSON.stringify(p.options), JSON.stringify(p.drafted ? ['join', 'refuse'] : ['retire', 'continue']), 'options の並び');
  const ov = Dopa.view.overall(s.player.stats);
  assert.ok(Math.abs(p.overall - ov) < 1e-9);
  if (p.kind === 'high') {
    assert.equal(p.threshold, C.draft.universityThreshold);
    assert.equal(p.nextRoute, ov >= C.draft.universityThreshold ? 'university' : 'workHigh');
  } else {
    assert.equal(p.threshold, null);
    assert.equal(p.nextRoute, 'workUniv');
  }
  assert.equal(p.joinBonus, p.drafted ? JOIN_BONUS[p.rank - 1] : null);
  // 入団時の伸びの目安（D-059）：モード補正後の値。画面の「全能力 +N（目安）」はこれを出す
  if (p.drafted) assert.ok(Math.abs(p.joinGrowth - p.joinBonus * C.modes[s.mode].growthMult) < 1e-9, 'pending.joinGrowth ＝ joinBonus × モードの成長の補正（' + s.mode + '）: ' + p.joinGrowth);
  else assert.equal(p.joinGrowth, null, '指名漏れの joinGrowth は null');
}

// 状態の性質（各局面で成り立つこと）
function assertState(Dopa, s, caps) {
  const C = Dopa.config;
  // JSON で写して同じ（NaN・undefined・Infinity・関数・循環参照がない）
  assertPlain(s, 'state');
  assert.equal(JSON.stringify(json(s)), JSON.stringify(s), 'state が JSON で写せない');
  assert.equal(s.v, 1);
  if (s.phase === 'result') assert.equal(s.pending, null);
  else assert.equal(s.pending.type, PENDING_OF_PHASE[s.phase], 'phase と pending.type');
  // 結果と終わり方（M6）：result の局面になったら ending が入り、入団なら result（SavedPlayer）、引退なら result は null
  if (s.phase === 'result') {
    assert.ok(s.ending && (s.ending.type === 'joined' || s.ending.type === 'retired'), 'result の局面には ending が入る');
    assert.equal(s.ending.saved, s.ending.type === 'joined');
    // 入団時の伸びの目安（D-059）：入団は数値、引退は null
    if (s.ending.type === 'retired') assert.equal(s.ending.joinGrowth, null, '引退の ending.joinGrowth は null');
    else assert.equal(typeof s.ending.joinGrowth, 'number', '入団の ending.joinGrowth は数値');
    assert.equal(s.result !== null, s.ending.saved, '入団のときだけ state.result がある');
  } else {
    assert.equal(s.ending, null, '終わるまで ending は null');
    assert.equal(s.result, null, '終わるまで result は null');
  }
  if (s.phase === 'draftChoice') assertChoicePending(Dopa, s);
  // 戻る先（M8、D-070・D-071）：mode と1年目以降は null、create は直前の mode の state、teammates は直前の create の state（入れ子は最大2段）
  const prev = s.setup && s.setup.prev;
  if (s.phase === 'create') {
    assert.ok(prev && prev.phase === 'mode' && prev.setup.prev === null, 'create の setup.prev は mode の state');
    assert.equal(prev.player, null);
  } else if (s.phase === 'teammates') {
    assert.ok(prev && prev.phase === 'create' && prev.player === null && prev.mode === s.mode, 'teammates の setup.prev は create の state');
    assert.ok(prev.setup.prev && prev.setup.prev.phase === 'mode' && prev.setup.prev.setup.prev === null);
    assert.equal(prev.setup.playerId, s.setup.playerId);
  } else assert.equal(prev, null, s.phase + ' の setup.prev は null');
  if (s.player) {
    const stats = C.player.stats[s.player.kind];
    assert.equal(JSON.stringify(Object.keys(s.player.stats)), JSON.stringify(stats));
    const cap = caps[s.mode];
    for (const k of stats) {
      const v = s.player.stats[k];
      assert.ok(Number.isFinite(v) && v >= 0 && v <= cap, k + ' が範囲外: ' + v);
    }
    const ab = s.player.abilities;
    assert.ok(ab.length <= C.abilities.maxCount, '特殊能力が多すぎる');
    assert.equal(new Set(ab.map((a) => a.id)).size, ab.length, '特殊能力が重複');
  }
  if (s.career) {
    const c = s.career;
    const spins = C.timeline.stages[c.stage].spins;
    assert.ok(c.year >= 1 && c.year <= spins);
    assert.ok(c.zoneYears >= 0 && c.zoneYears <= 3);
    assert.ok(c.spin >= 1 && c.spin <= C.timeline.maxSpins);
    assert.equal(c.stages[c.stages.length - 1].stage, c.stage);
    // 通算のスピン数 = 前の段階の年数の和 + いまの年
    let sum = 0;
    for (const st of c.stages.slice(0, -1)) sum += C.timeline.stages[st.stage].spins;
    assert.equal(c.spin, sum + c.year, '通算スピン');
    const rec = c.stages[c.stages.length - 1];
    assert.equal(rec.years.length, c.year);
    if (c.school.type === 'poor') assert.ok(['jackpot', 'normal', 'bust'].includes(c.luck));
    else assert.equal(c.luck, null);
    if (c.regular) assert.ok(rec.regularYear !== null && rec.regularYear <= c.year);
  }
}

// events の中身の確認
// 企画書「大会 ＞ 結果とボーナス」（段の名前と大会名の表）を写したもの。高校の名前は地方大会、小学・中学は地区大会（D-065 (1)）
const CUP_TIERS = (local) => [local + 'で敗退', local + 'ベスト8', local + '優勝（全国出場）', '全国ベスト8', '全国優勝'];
const SPEC_TOURNAMENT = {
  elementary: { format: 'cup', title: 'ドパっ子杯', local: 'ドパっ子杯 地区大会', national: 'ドパっ子杯 全国大会', tiers: CUP_TIERS('地区大会') },
  junior: { format: 'cup', title: '翔球旗', local: '翔球旗 地区大会', national: '翔球旗 全国大会', tiers: CUP_TIERS('地区大会') },
  high: { format: 'cup', title: '白陽旗', local: '白陽旗 地方大会', national: '白陽旗 全国大会', tiers: CUP_TIERS('地方大会') },
  university: { format: 'league', title: '星彩大学リーグ', local: '星彩大学リーグ 春', national: '星彩大学リーグ 秋', tiers: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '春秋連覇'] },
  workHigh: { format: 'league', title: '鋼星リーグ', local: '鋼星リーグ 前期', national: '鋼星リーグ 後期', tiers: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'] },
  workUniv: { format: 'league', title: '鋼星リーグ', local: '鋼星リーグ 前期', national: '鋼星リーグ 後期', tiers: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'] },
};

function assertEventsDetail(Dopa, before, action, after, events) {
  const C = Dopa.config;
  for (const e of events) {
    if (e.type === 'spin') {
      assert.equal(e.reels.length, C.slot.reels[after.player.kind]);
      for (const r of e.reels) {
        assert.ok(Number.isFinite(r.gain) && r.gain >= 0);
        assert.ok(Math.abs(r.after - (r.before + r.gain)) < 1e-9);
      }
      if (e.injured) assert.ok(e.reels.every((r) => r.outcome === 'miss' && r.gain === 0));
    }
    if (e.type === 'tournament') {
      assert.ok(e.tier >= 0 && e.tier <= 4 && e.tier <= e.naturalTier);
      assert.ok(e.bestTier >= e.tier);
      // M7（D-063・D-065）：形（小学・中学・高校はトーナメント 'cup'、大学・社会人はリーグ戦 'league'）、大会のまとめの名前、段の名前（段階ごと）。
      // 期待する値は企画書「大会」の表から書き写した（config を読まない）
      const want = SPEC_TOURNAMENT[e.stage];
      assert.ok(want, '知らない段階 ' + e.stage);
      assert.equal(e.format, want.format, 'tournament.format（' + e.stage + '）');
      assert.equal(e.title, want.title, 'tournament.title（' + e.stage + '）');
      assert.equal(e.localName, want.local, 'tournament.localName');
      assert.equal(e.nationalName, want.national, 'tournament.nationalName');
      assert.equal(Dopa.view.tournamentFormat(e.stage), want.format);
      assert.equal(Dopa.view.tierLabel(e.tier, e.stage), want.tiers[e.tier], 'view.tierLabel（' + e.stage + '・' + e.tier + '）');
      assert.equal(Dopa.view.tierLabel(e.naturalTier, e.stage), want.tiers[e.naturalTier]);
      assert.equal(before.pending && before.pending.type, 'playTournament');
      assert.equal(before.pending.format, want.format, 'pending.format');
      assert.equal(before.pending.title, want.title, 'pending.title');
      assert.equal(before.pending.localName, want.local);
      assert.equal(before.pending.nationalName, want.national);
      if (want.format === 'league') for (const label of want.tiers) assert.ok(!/全国|地方|地区/.test(label), 'リーグ戦の段の名前に全国・地方・地区が出る: ' + label);
    }
    if (e.type === 'zone') assert.ok(['enter', 'continue', 'end'].includes(e.status));
    if (e.type === 'routeDecided') {
      // ドラフトのあとに進む：高校は総合（ドラフト時点）が50以上なら大学、未満なら高卒社会人。大学は大卒社会人（D-030）
      assert.equal(action.type, 'decideDraft', 'routeDecided は decideDraft のあとだけ');
      const pend = before.pending;
      const ov = Dopa.view.overall(before.player.stats);
      assert.ok(Math.abs(e.overall - ov) < 1e-9, 'routeDecided の overall');
      assert.ok(Math.abs(pend.overall - ov) < 1e-9, 'pending.overall');
      if (e.from === 'high') assert.equal(e.next, ov >= C.draft.universityThreshold ? 'university' : 'workHigh');
      else assert.equal(e.next, 'workUniv');
      assert.equal(e.next, pend.nextRoute, 'pending.nextRoute と一致');
      assert.equal(e.threshold, e.from === 'high' ? C.draft.universityThreshold : null);
      assert.equal(e.reason, action.choice === 'refuse' ? 'refused' : 'undrafted');
      assert.equal(after.pending.stage, e.next);
      // 進んでも（拒否しても）伸びない：能力は変わらない
      assert.equal(JSON.stringify(after.player.stats), JSON.stringify(before.player.stats), '進む・拒否で能力が変わった');
    }
    if (e.type === 'draft') {
      assert.ok(e.chance >= 0 && e.chance <= 1);
      assert.ok(!('team' in e), 'draft イベントに球団（team）がある（D-057）');
      assert.equal(e.decision, null, 'draft イベントの decision は null');
      assert.ok(Number.isFinite(e.scout.total));
      if (e.drafted) {
        assert.ok(Number.isInteger(e.rank) && e.rank >= 1 && e.rank <= 6, '指名順位は1〜6（育成はない）: ' + e.rank);
        assert.equal(e.rank, expectedRank(e.scout.total - e.line), '指名順位が「スカウト評価 − ライン」の表と違う（D-055）');
      } else assert.equal(e.rank, null);
    }
    if (e.type === 'draftDecision') {
      const auto = action.type === 'draft';
      const d = events.find((x) => x.type === 'draft');
      assert.equal(e.auto, auto, 'auto は社会人の自動の選択のときだけ true');
      if (auto) {
        assert.ok(e.kind === 'workHigh' || e.kind === 'workUniv', '自動の選択は社会人だけ');
        assert.equal(e.choice, d.drafted ? 'join' : 'retire', '社会人は指名なら入団、指名漏れなら引退');
        assert.equal(e.drafted, d.drafted);
        assert.equal(e.rank, d.rank);
      } else {
        assert.ok(before.pending.options.includes(e.choice));
        assert.equal(e.choice, action.choice);
        assert.equal(e.kind, before.pending.kind);
        assert.equal(e.drafted, before.pending.drafted);
        assert.equal(e.rank, before.pending.rank);
      }
      if (e.drafted) assert.ok(e.choice === 'join' || e.choice === 'refuse');
      else assert.ok(e.choice === 'retire' || e.choice === 'continue');
    }
    if (e.type === 'draftBonus') assertBonus(Dopa, before, action, after, events, e);
    if (e.type === 'gameEnded') {
      const dd = events.find((x) => x.type === 'draftDecision');
      assert.ok(dd, 'gameEnded の前に draftDecision');
      assert.equal(e.ending, dd.choice === 'join' ? 'joined' : 'retired');
      assert.equal(e.saved, e.ending === 'joined');
      assert.equal(e.drafted, e.saved, 'gameEnded.drafted は入団したかどうか');
      assert.equal(e.draftRank, e.saved ? dd.rank : null);
      assert.equal(e.route, dd.kind);
      // 入団のときだけ伸びる（draftBonus）。やめる・引退では能力は変わらない
      if (!events.some((x) => x.type === 'draftBonus')) assert.equal(JSON.stringify(after.player.stats), JSON.stringify(before.player.stats), 'やめる・引退で能力が変わった');
    }
  }
  // phase の動き
  const ph = after.phase;
  const allowed = {
    chooseMode: ['create'], createPlayer: ['teammates'], chooseTeammates: ['spin'],
    chooseSchool: ['spin'], spin: ['spin', 'tournament', 'school', 'draft'],
    playTournament: ['spin', 'school', 'draft'], draft: ['draftChoice', 'result'], decideDraft: ['result', 'school'],
  };
  assert.ok(allowed[action.type].includes(ph), action.type + ' のあとの phase ' + ph);
  // draft のあと：高校・大学は選択の局面、社会人は終わり。decideDraft のあと：入団・やめるは終わり、進む・拒否は進学先選び
  if (action.type === 'draft') {
    const kind = before.pending.kind;
    assert.equal(ph, kind === 'high' || kind === 'university' ? 'draftChoice' : 'result', kind + ' のドラフトのあとの phase');
  }
  if (action.type === 'decideDraft') assert.equal(ph, action.choice === 'join' || action.choice === 'retire' ? 'result' : 'school');
}

// 終わった state の確認（ルート・年表・終わり方・保存データ）。入団（joined）でも引退（retired）でも使う。
// 戻り値：ルートの名前（経歴の段階の並びで決まる4つの道。入団・引退どちらでも、最後の段階の道）
function assertResult(Dopa, state, expectedMode, log) {
  const C = Dopa.config;
  const res = state.result;
  const end = state.ending;
  assert.equal(state.phase, 'result');
  assert.ok(end, 'ending がない');
  const joined = end.type === 'joined';
  assert.equal(res !== null, joined, '保存するのは入団した選手だけ（引退は state.result が null）');
  assert.equal(state.mode, expectedMode);
  const routeStages = {
    high: ['elementary', 'junior', 'high'],
    university: ['elementary', 'junior', 'high', 'university'],
    workHigh: ['elementary', 'junior', 'high', 'workHigh'],
    workUniv: ['elementary', 'junior', 'high', 'university', 'workUniv'],
  };
  const records = state.career.stages;
  const stageList = records.map((c) => c.stage);
  const total = state.career.spin;
  // 経歴の段階の並びは4つの道のどれか
  const okRoute = Object.keys(routeStages).find((k) => JSON.stringify(routeStages[k]) === JSON.stringify(stageList));
  assert.ok(okRoute, '経歴の並び ' + stageList);
  const lines = { high: 12, university: 16, workHigh: 15, workUniv: 18 };
  assert.equal(total, lines[okRoute], '通算スピン数');
  assert.ok(total >= C.timeline.minSpins && total <= C.timeline.maxSpins);
  // ドラフトの結果と選択：ドラフトのある段階は、選択が記録されている。最後のドラフトだけが入団か引退で、前のは拒否か進む
  const withDraft = records.filter((r) => r.draft);
  assert.ok(withDraft.length >= 1);
  const last = withDraft[withDraft.length - 1];
  assert.equal(last, records[records.length - 1], '最後の段階が最後のドラフト');
  assert.equal(last.draft.decision, joined ? 'join' : 'retire', '最後のドラフトの選択');
  for (const r of withDraft.slice(0, -1)) {
    assert.equal(r.draft.decision, r.draft.drafted ? 'refuse' : 'continue', r.stage + ' のドラフトの選択');
    assert.ok(r.draft.kind === 'high' || r.draft.kind === 'university', '途中で進めるのは高校・大学のドラフトだけ');
  }
  // 終わったとき：入団なら指名されていて、社会人のドラフトで指名漏れなら引退。高校・大学で指名漏れなら、やめたとき（retire）だけ
  if (joined) assert.equal(last.draft.drafted, true);
  else if (last.draft.kind === 'workHigh' || last.draft.kind === 'workUniv') assert.equal(last.draft.drafted, false, '社会人で引退するのは指名漏れのとき');
  // ending（docs/api.md 4節 Ending）
  assert.equal(end.stage, state.career.stage);
  assert.equal(end.route, last.draft.kind);
  assert.equal(end.drafted, joined);
  assert.equal(end.draftRank, joined ? last.draft.rank : null);
  assert.equal(end.draftAge, C.draft.ages[last.draft.kind]);
  assert.equal(end.joinBonus, joined ? JOIN_BONUS[last.draft.rank - 1] : null);
  assert.ok(Math.abs(end.overall - Dopa.view.overall(state.player.stats)) < 1e-9, 'ending.overall');
  assert.equal(
    JSON.stringify(end.refused),
    JSON.stringify(withDraft.filter((r) => r.draft.decision === 'refuse').map((r) => ({ kind: r.draft.kind, rank: r.draft.rank }))),
    'ending.refused'
  );
  // 経歴の各段階の大会数
  for (const r of records) assert.equal(r.years.length, C.timeline.stages[r.stage].spins);
  // 引退・入団どちらでも、保存データを作る関数の答えが state.result と同じ（引退は null）
  assert.equal(JSON.stringify(Dopa.engine.toSavedPlayer(state)), JSON.stringify(res));
  if (log) assertLog(Dopa, state, log, end, joined, records, withDraft);
  if (!joined) return okRoute;

  // ここから入団した選手（SavedPlayer）
  assert.equal(res.mode, expectedMode);
  assert.equal(res.drafted, true, '保存するのは入団した選手だけ');
  assert.ok(Number.isInteger(res.draftRank) && res.draftRank >= 1 && res.draftRank <= 6, '指名順位は1〜6（育成はない）: ' + res.draftRank);
  assert.ok(!('team' in res), 'SavedPlayer に球団（team）がある（D-057）');
  assert.equal(res.draftRank, last.draft.rank);
  assert.equal(res.route, last.draft.kind, 'route は入団したドラフトの種類');
  assert.equal(res.route, stageList[stageList.length - 1], 'route は最後の段階');
  assert.equal(res.draftAge, C.draft.ages[res.route]);
  assert.equal(res.career.length, records.length);
  for (const c of res.career) assert.equal(c.tiers.length, C.timeline.stages[c.stage].spins);
  res.career.forEach((c, i) => {
    assert.equal(JSON.stringify(c.tiers), JSON.stringify(records[i].years.map((y) => y.tier)), c.stage + ' の tiers');
    assert.equal(c.draft ? c.draft.decision : null, records[i].draft ? records[i].draft.decision : null, c.stage + ' の draft.decision');
    if (c.draft) {
      assert.ok(c.draft.decision === 'join' || c.draft.decision === 'refuse' || c.draft.decision === 'continue', '保存される選択は join・refuse・continue');
      assert.ok(Number.isInteger(c.draft.rank) || c.draft.rank === null);
      assert.ok(!('team' in c.draft));
    }
  });
  // 保存する能力・総合は、入団時の伸びのあとの値（小数第2位に丸める）。draftBonus と一致する
  const dec = C.save.statDecimals;
  const rnd = (v) => Math.round(v * 10 ** dec) / 10 ** dec;
  for (const k of C.player.stats[state.player.kind]) {
    assert.equal(res.stats[k], rnd(state.player.stats[k]), k + ' の保存値');
    assert.ok(res.stats[k] >= 0 && res.stats[k] <= MODE_CAPS[expectedMode]);
  }
  assert.ok(Math.abs(res.overall - rnd(Dopa.view.overall(state.player.stats))) < 0.011);
  if (log) {
    const bonus = log.flatMap((l) => l.events).find((e) => e.type === 'draftBonus');
    assert.ok(bonus, '入団したのに draftBonus がない');
    assert.ok(Math.abs(Dopa.view.overall(state.player.stats) - bonus.overallAfter) < 1e-9, 'SavedPlayer の総合と draftBonus.overallAfter');
  }
  // SavedPlayer の往復
  const store = Dopa.save.addPlayer(Dopa.save.emptyStore(), res).store;
  const text = Dopa.save.serialize(store);
  const back = Dopa.save.parse(text);
  assert.equal(back.ok, true);
  assert.equal(back.dropped, 0);
  assert.equal(JSON.stringify(back.store.players[0]), JSON.stringify(res), 'SavedPlayer の往復');
  assert.equal(Dopa.save.serialize(back.store), text);
  return okRoute;
}

// events の通し（log）と最後の state の突き合わせ
function assertLog(Dopa, state, log, end, joined, records, withDraft) {
  const total = state.career.spin;
  const evs = log.flatMap((l) => l.events);
  assert.equal(evs.filter((e) => e.type === 'spin').length, total, 'spin イベントの数 = 通算スピン数');
  assert.equal(evs.filter((e) => e.type === 'yearStarted').length, total, 'yearStarted の数');
  assert.equal(evs.filter((e) => e.type === 'gameEnded').length, 1);
  assert.equal(evs.filter((e) => e.type === 'growthTypeRevealed').length, 1);
  assert.equal(evs.filter((e) => e.type === 'geniusRevealed').length, state.player.genius ? 1 : 0);
  // ドラフトの流れ：draft の数 = ドラフトのある段階の数。draftDecision は draft ごとに1つ。draftBonus は入団のときだけ1つ
  const draftEvs = evs.filter((e) => e.type === 'draft');
  assert.equal(draftEvs.length, withDraft.length);
  const decisions = evs.filter((e) => e.type === 'draftDecision');
  assert.equal(decisions.length, draftEvs.length, 'draftDecision は draft ごとに1つ');
  assert.equal(evs.filter((e) => e.type === 'draftBonus').length, joined ? 1 : 0, '入団時の伸びは入団のときだけ（拒否・やめる・進むでは出ない）');
  assert.equal(evs.filter((e) => e.type === 'routeDecided').length, withDraft.length - 1, '進む・拒否のたびに routeDecided');
  draftEvs.forEach((d, i) => {
    assert.equal(d.kind, withDraft[i].draft.kind);
    assert.equal(decisions[i].kind, d.kind);
    assert.equal(decisions[i].choice, withDraft[i].draft.decision, d.kind + ' の draftDecision と経歴の decision');
    assert.equal(d.rank, withDraft[i].draft.rank);
    assert.equal(d.drafted, withDraft[i].draft.drafted);
  });
  // 並び：draft → draftDecision →（draftBonus →）gameEnded / routeDecided
  const names = evs.filter((e) => ['draft', 'draftDecision', 'draftBonus', 'routeDecided', 'gameEnded'].includes(e.type)).map((e) => e.type);
  const gameEnded = evs.find((e) => e.type === 'gameEnded');
  assert.equal(gameEnded.ending, end.type);
  assert.equal(gameEnded.saved, end.saved);
  assert.equal(gameEnded.route, end.route);
  assert.equal(names[names.length - 1], 'gameEnded');
  // 大会の結果が経歴と合う（段階ごと）
  let stageIdx = -1;
  const tiersByStage = [];
  for (const e of evs) {
    if (e.type === 'stageStarted') { tiersByStage.push([]); stageIdx++; }
    if (e.type === 'yearStarted') tiersByStage[stageIdx].push(null);
    if (e.type === 'tournament') tiersByStage[stageIdx][e.year - 1] = e.tier;
  }
  records.forEach((c, i) => {
    assert.equal(JSON.stringify(c.years.map((y) => y.tier)), JSON.stringify(tiersByStage[i]), c.stage + ' の tiers');
    const best = Math.max(-1, ...tiersByStage[i].filter((t) => t !== null));
    assert.equal(c.bestTier, best, c.stage + ' の bestTier');
    if (c.stage === 'elementary') assert.ok(tiersByStage[i].slice(0, 5).every((t) => t === null), '小1〜小5に大会はない');
  });
  // YearRecord が events と合う（ケガ・ゾーン・大会）
  const yearsByStage = [];
  let st = -1;
  for (const e of evs) {
    if (e.type === 'stageStarted') { yearsByStage.push([]); st++; }
    if (e.type === 'yearStarted') yearsByStage[st].push({ injured: false, tier: null, zone: null });
    if (e.type === 'spin') {
      const y = yearsByStage[st][yearsByStage[st].length - 1];
      y.injured = e.injured;
      y.zone = e.zone;
    }
    if (e.type === 'tournament') yearsByStage[st][e.year - 1].tier = e.tier;
  }
  state.career.stages.forEach((rec, i) => {
    assert.equal(rec.years.length, yearsByStage[i].length);
    rec.years.forEach((y, j) => {
      assert.equal(y.injured, yearsByStage[i][j].injured, rec.stage + ' ' + (j + 1) + '年目の injured');
      assert.equal(y.tier, yearsByStage[i][j].tier, rec.stage + ' ' + (j + 1) + '年目の tier');
      assert.equal(y.zone, yearsByStage[i][j].zone, rec.stage + ' ' + (j + 1) + '年目の zone');
      assert.equal(y.year, j + 1);
    });
  });
  const stageEnded = evs.filter((e) => e.type === 'stageEnded');
  assert.equal(stageEnded.length, records.length);
  stageEnded.forEach((e, i) => assert.equal(e.bestTier, records[i].bestTier));
}

module.exports = { assertPlain, loadEngine, makeRand, playThrough, assertResult, assertState, deepFreeze, json, typesOf, GRAMMAR, backDetour };
