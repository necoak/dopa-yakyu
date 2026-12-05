'use strict';
// 通しプレイの自動テスト（T-108 の検証で作り始めた。T-304 の前段）の道具。
// エンジンとは別の乱数（xorshift）で「ランダムな操作」を作り、1プレイを最後まで進めながら
// 各 step ごとに不変の性質を調べる。違反は例外（assert）で報告する。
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
  spin: 'spin', tournament: 'playTournament', draft: 'draft',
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
  draft: '^draft( gameEnded| routeDecided)$',
};

function typesOf(events) {
  return events.map((e) => e.type).join(' ');
}

const KNOWN_EVENTS = new Set([
  'modeChosen', 'playerCreated', 'geniusRevealed', 'abilityGained', 'abilityMissed', 'abilityLost', 'teammatesJoined',
  'stageStarted', 'yearStarted', 'regularCheck', 'zone', 'poorLuck', 'spin', 'tournamentSkipped', 'tournament', 'milestone',
  'growthTypeRevealed', 'stageEnded', 'draft', 'routeDecided', 'gameEnded',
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

// 1プレイを最後まで進める。
//   opts：{ seed, mode, kind: 'pitcher'|'batter'|'any', policy: 'smart'|'random', teammates, freeze, beforeStep, onStep }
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
  const caps = { normal: 100, easy: 85, veryEasy: 75 };
  while (state.phase !== 'result') {
    if (++steps > 200) throw new Error('終わらない: seed ' + opts.seed);
    assertState(Dopa, state, caps);
    let action = Dopa.sim.autoAction(state, { policy, mode, position, teammates: opts.teammates || [] });
    if (state.pending.type === 'chooseSchool' && policy === 'random') action = { type: 'chooseSchool', index: rand.int(0, state.pending.offers.length - 1) };
    if (state.pending.type === 'chooseTeammates' && opts.teammates) action = { type: 'chooseTeammates', teammates: opts.teammates };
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
    // 節目の抽選（ひらめき・継承）は、段階の最終年の終わりに行う。本塁打の才は、スピンした年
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
    state = r.state;
    if (opts.onStep) opts.onStep(state, action, r.events);
  }
  assertState(Dopa, state, caps);
  return { state, log, steps };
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
    }
    if (e.type === 'zone') assert.ok(['enter', 'continue', 'end'].includes(e.status));
    if (e.type === 'routeDecided') {
      // 指名漏れのあとの進路：高校は総合（ドラフト時点）が50以上なら大学、未満なら高卒社会人。大学は大卒社会人（D-030）
      const ov = Dopa.view.overall(before.player.stats);
      assert.ok(Math.abs(e.overall - ov) < 1e-9, 'routeDecided の overall');
      if (e.from === 'high') assert.equal(e.next, ov >= C.draft.universityThreshold ? 'university' : 'workHigh');
      else assert.equal(e.next, 'workUniv');
      assert.equal(after.pending.stage, e.next);
    }
    if (e.type === 'draft') {
      assert.ok(e.chance >= 0 && e.chance <= 1);
      if (e.drafted) assert.ok(e.team && typeof e.team.name === 'string');
      else assert.equal(e.team, null);
    }
  }
  // phase の動き
  const ph = after.phase;
  const allowed = {
    chooseMode: ['create'], createPlayer: ['teammates'], chooseTeammates: ['spin'],
    chooseSchool: ['spin'], spin: ['spin', 'tournament', 'school', 'draft'],
    playTournament: ['spin', 'school', 'draft'], draft: ['result', 'school'],
  };
  assert.ok(allowed[action.type].includes(ph), action.type + ' のあとの phase ' + ph);
}

// 終わった state の確認（ルート・年表・保存データ）
function assertResult(Dopa, state, expectedMode, log) {
  const C = Dopa.config;
  const res = state.result;
  assert.ok(res, 'result がない');
  assert.equal(res.mode, expectedMode);
  assert.equal(state.phase, 'result');
  const routeStages = {
    high: ['elementary', 'junior', 'high'],
    university: ['elementary', 'junior', 'high', 'university'],
    workHigh: ['elementary', 'junior', 'high', 'workHigh'],
    workUniv: ['elementary', 'junior', 'high', 'university', 'workUniv'],
  };
  const stageList = res.career.map((c) => c.stage);
  const total = state.career.spin;
  // 経歴の段階の並びは4つの道のどれか
  const okRoute = Object.keys(routeStages).find((k) => JSON.stringify(routeStages[k]) === JSON.stringify(stageList));
  assert.ok(okRoute, '経歴の並び ' + stageList);
  const lines = {
    high: 12, university: 16, workHigh: 15, workUniv: 18,
  };
  assert.equal(total, lines[okRoute], '通算スピン数');
  assert.ok(total >= C.timeline.minSpins && total <= C.timeline.maxSpins);
  // route は最後に受けたドラフト = 最後の段階のドラフト種類
  const lastStage = stageList[stageList.length - 1];
  assert.equal(res.route, lastStage === 'elementary' ? null : lastStage, 'route');
  for (const c of res.career) assert.equal(c.tiers.length, C.timeline.stages[c.stage].spins);
  if (res.drafted) {
    assert.ok(res.draftRank === 'development' || (res.draftRank >= 1 && res.draftRank <= 6));
    assert.equal(typeof res.team, 'string');
  } else {
    assert.equal(res.draftRank, null);
    assert.equal(res.team, null);
    assert.ok(res.route === 'workHigh' || res.route === 'workUniv', '指名漏れで終わるのは社会人だけ');
  }
  if (log) {
    const evs = log.flatMap((l) => l.events);
    assert.equal(evs.filter((e) => e.type === 'spin').length, total, 'spin イベントの数 = 通算スピン数');
    assert.equal(evs.filter((e) => e.type === 'yearStarted').length, total, 'yearStarted の数');
    assert.equal(evs.filter((e) => e.type === 'gameEnded').length, 1);
    assert.equal(evs.filter((e) => e.type === 'growthTypeRevealed').length, 1);
    assert.equal(evs.filter((e) => e.type === 'geniusRevealed').length, state.player.genius ? 1 : 0);
    const draftEvs = evs.filter((e) => e.type === 'draft');
    assert.equal(draftEvs.length, res.career.filter((c) => c.draft).length);
    const last = draftEvs[draftEvs.length - 1];
    assert.equal(last.drafted, res.drafted);
    assert.equal(last.kind, res.route);
    assert.equal(last.rank, res.draftRank);
    // 大会の結果が経歴と合う（段階ごと）
    let stageIdx = -1;
    const tiersByStage = [];
    for (const e of evs) {
      if (e.type === 'stageStarted') { tiersByStage.push([]); stageIdx++; }
      if (e.type === 'yearStarted') tiersByStage[stageIdx].push(null);
      if (e.type === 'tournament') tiersByStage[stageIdx][e.year - 1] = e.tier;
    }
    res.career.forEach((c, i) => {
      assert.equal(JSON.stringify(c.tiers), JSON.stringify(tiersByStage[i]), c.stage + ' の tiers');
      const best = Math.max(-1, ...c.tiers.filter((t) => t !== null));
      assert.equal(c.bestTier, best, c.stage + ' の bestTier');
      if (c.stage === 'elementary') assert.ok(c.tiers.slice(0, 5).every((t) => t === null), '小1〜小5に大会はない');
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
    assert.equal(stageEnded.length, res.career.length);
    stageEnded.forEach((e, i) => assert.equal(e.bestTier, res.career[i].bestTier));
  }
  // SavedPlayer の往復
  const store = Dopa.save.addPlayer(Dopa.save.emptyStore(), res).store;
  const text = Dopa.save.serialize(store);
  const back = Dopa.save.parse(text);
  assert.equal(back.ok, true);
  assert.equal(back.dropped, 0);
  assert.equal(JSON.stringify(back.store.players[0]), JSON.stringify(res), 'SavedPlayer の往復');
  assert.equal(Dopa.save.serialize(back.store), text);
  assert.equal(JSON.stringify(Dopa.engine.toSavedPlayer(state)), JSON.stringify(res));
  return okRoute;
}

module.exports = { assertPlain, loadEngine, makeRand, playThrough, assertResult, assertState, deepFreeze, json, typesOf, GRAMMAR };
