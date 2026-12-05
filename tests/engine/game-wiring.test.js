'use strict';
// T-308：game.js の配線。6段階 × 3モードで、step が規則の関数（core.slot・core.tournament・core.draft・core.school）に
// 正しい引数を渡していることを、step の結果と、関数を単体で呼んだ結果の一致で確かめる。
// T-110 の QA で見つからなかった配線の誤り（大卒社会人のスピンにチームメイトの成長が効かない、中学・高卒社会人の大会に
// チームメイトの補正が効かない、大卒社会人のドラフトにモードの補正が効かない、大学の大会が学校の種類どおりでない）を検出する。
//
// 期待する引数はテストの中で、操作の前の state と、規則（企画書・docs/api.md 7節・game.js の先頭の説明）から組み立てる：
//   - モードは newGame のあとに選んだもの、チームメイトの成長ボーナスは newGame の teammateBonus（上限の0.15）。
//     どちらも、すべての段階のスピン・大会（モードはドラフトも）に効く
//   - 学校の種類は、選んだ候補（chooseSchool の offers[index]）か、小学ならキッズチーム
//   - 乱数は state.rng の1本を、年の始め → スピン →（大会）→ 次の年の始め の順に使う
// 大会の結果は乱数1つで決まるので、引数の違いが結果に出ない回もある。そこで多くのプレイで確かめる
// （段階 × モードごとの回数の下限もテストで確かめる）。
//
// 高校・大学のドラフトで指名されると、その先の段階に進まない。超接待では大学・大卒社会人までほとんど進まないので、
// 3回に2回のプレイでは、ドラフトの前の state の乱数だけを差し替えて指名漏れを選ぶ（規則の入力は乱数以外そのまま）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const core = Dopa.core;
const E = Dopa.engine;
const SIM = Dopa.sim;
const MODES = Object.keys(C.modes);
const STAGES = Object.keys(C.timeline.stages);
const BONUS = C.teammates.bonusCap; // 0 より大きければ、チームメイトの効き目が結果に出る
const SEEDS_PER_MODE = 90;
const STEER_TRIES = 400; // 指名漏れを探すときに乱数を差し替える回数の上限
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);

const lastRecord = (s) => s.career.stages[s.career.stages.length - 1];
const overallOf = (player) => core.draft.overall(player.stats);
const spinsOf = (stage) => C.timeline.stages[stage].spins;

// ---------------------------------------------------------------------------
// 1プレイを記録する（必要なら高校・大学のドラフトで指名漏れを選ぶ）
// ---------------------------------------------------------------------------

function playLog(seed, mode, steer) {
  const opts = { seed, mode, teammateBonus: BONUS, policy: 'random' };
  let state = E.newGame({ seed, now: 0, teammateBonus: BONUS }).state;
  const steps = [];
  for (let i = 0; state.phase !== 'result'; i++) {
    if (i > 200) throw new Error('終わらない');
    const action = SIM.autoAction(state, opts);
    let before = state;
    let r = E.step(before, action);
    const stage = state.career && state.career.stage;
    if (steer && action.type === 'draft' && hasNextRoute(stage)) {
      for (let k = 1; k <= STEER_TRIES && !r.events.some((e) => e.type === 'routeDecided'); k++) {
        before = Object.assign({}, state, { rng: core.rng.create(seed * 100003 + k) });
        r = E.step(before, action);
      }
    }
    steps.push({ before, action, events: r.events, after: r.state });
    state = r.state;
  }
  return steps;
}

// 指名漏れで次の段階に進むことがあるドラフト（高校・大学）
function hasNextRoute(stage) {
  const kind = stage && C.timeline.stages[stage].draft;
  if (!kind) return false;
  return [C.stats.min, C.stats.max].some((ov) => core.draft.nextRoute(kind, ov, C).next !== null);
}

// ---------------------------------------------------------------------------
// 操作ごとの期待値（関数を単体で呼ぶ）
// ---------------------------------------------------------------------------

// 年の始め：events[at] が yearStarted、続きが core.school.yearStart の events と同じ。戻り値はそのあとの乱数
function checkYearStart(ctx, y, label) {
  const ev = ctx.events[y.at];
  assert.equal(ev && ev.type, 'yearStarted', label + '：yearStarted');
  assert.equal(ev.stage, y.stage, label);
  assert.equal(ev.year, y.year, label);
  const res = core.school.yearStart(
    {
      schoolType: y.schoolType,
      stage: y.stage,
      year: y.year,
      overall: overallOf(y.player),
      regular: y.regular,
      zoneYears: y.zoneYears,
      mode: ctx.mode,
      abilities: y.player.abilities,
    },
    y.rng,
    C
  );
  deq(ctx.events.slice(y.at + 1, y.at + 1 + res.events.length), res.events, label + '：年の始めの events（school.yearStart）');
  return res;
}

// スピンか大会のあと、同じ段階の次の年に進んだとき：年の始めと、操作のあとの state
function checkNextYear(ctx, c, player, rng, at, label) {
  const res = checkYearStart(
    ctx,
    { at, stage: c.stage, year: c.year + 1, schoolType: c.school.type, regular: c.regular, zoneYears: c.zoneYears, player, rng },
    label + '：次の年'
  );
  deq(ctx.after.rng, res.rng, label + '：乱数');
  deq(ctx.after.player, player, label + '：選手');
  assert.equal(ctx.after.career.regular, res.regular, label);
  assert.equal(ctx.after.career.zoneYears, res.zoneYears, label);
}

function checkSpin(ctx, label) {
  const { before, events, after, mode } = ctx;
  const c = before.career;
  const schoolMult = core.school.practiceMult({ schoolType: c.school.type, regular: c.regular, luck: c.luck }, C);
  const exp = core.slot.spin(
    { player: before.player, mode, stage: c.stage, year: c.year, zone: c.zoneYears > 0, schoolMult, teammateBonus: BONUS },
    before.rng,
    C
  );
  deq(events.slice(0, exp.events.length), exp.events, label + '：spin の events（slot.spin）');
  // 念のため：倍率の内訳にモードとチームメイトが入っている
  assert.equal(exp.events[0].multParts.teammates, 1 + BONUS, label);
  assert.equal(exp.events[0].multParts.mode, C.modes[mode].growthMult, label);

  const entry = core.tournament.entry({ schoolType: c.school.type, stage: c.stage, year: c.year, regular: c.regular }, C);
  if (entry.ok) {
    const n = core.tournament.names(c.stage, C);
    deq(after.pending, { type: 'playTournament', stage: c.stage, year: c.year, localName: n.localName, nationalName: n.nationalName }, label);
    deq(after.rng, exp.rng, label + '：乱数');
    deq(after.player, exp.player, label + '：選手');
    return;
  }
  let at = exp.events.length;
  if (entry.event) {
    deq(events[at], entry.event, label + '：tournamentSkipped');
    at++;
  }
  if (c.year < spinsOf(c.stage)) checkNextYear(ctx, c, exp.player, exp.rng, at, label);
}

function checkTournament(ctx, label) {
  const { before, events, mode } = ctx;
  const c = before.career;
  const exp = core.tournament.play(
    {
      player: before.player,
      mode,
      stage: c.stage,
      year: c.year,
      schoolType: c.school.type,
      teammateBonus: BONUS,
      bestTier: lastRecord(before).bestTier,
    },
    before.rng,
    C
  );
  deq(events[0], exp.event, label + '：tournament の event（tournament.play）');
  if (c.year < spinsOf(c.stage)) checkNextYear(ctx, c, exp.player, exp.rng, 1, label);
}

function checkDraft(ctx, label) {
  const { before, events, after, mode } = ctx;
  const stage = before.career.stage;
  const kind = C.timeline.stages[stage].draft;
  assert.ok(kind, label + '：ドラフトのある段階');
  deq(before.pending, { type: 'draft', kind, age: C.draft.ages[kind] }, label);
  const exp = core.draft.decide({ kind, mode, player: before.player, record: lastRecord(before) }, before.rng, C);
  deq(events.slice(0, exp.events.length), exp.events, label + '：draft の events（draft.decide）');
  deq(lastRecord(after).draft, exp.record.draft, label + '：記録');
  if (exp.next) {
    const offers = core.school.rollOffers({ stage: exp.next, overall: overallOf(before.player) }, exp.rng, C);
    deq(after.pending, { type: 'chooseSchool', stage: exp.next, offers: offers.offers }, label + '：次の段階の候補（school.rollOffers）');
    deq(after.rng, offers.rng, label + '：乱数');
  } else {
    assert.equal(after.phase, 'result', label);
  }
}

function checkChooseSchool(ctx, label) {
  const { before, action, events, after } = ctx;
  const stage = before.pending.stage;
  const school = before.pending.offers[action.index].school;
  deq(after.career.school, school, label + '：選んだ学校');
  assert.equal(after.career.stage, stage, label);
  deq(events[0], core.school.startStage(stage, school, C).event, label + '：stageStarted');
  const res = checkYearStart(
    ctx,
    { at: 1, stage, year: 1, schoolType: school.type, regular: false, zoneYears: before.career.zoneYears, player: before.player, rng: before.rng },
    label
  );
  deq(after.rng, res.rng, label + '：乱数');
}

function checkChooseTeammates(ctx, label) {
  const { before, events, after } = ctx;
  const k = core.school.kidsSchool(before.rng, C);
  deq(after.career.school, k.school, label + '：キッズチーム');
  const at = events.findIndex((e) => e.type === 'yearStarted');
  const res = checkYearStart(
    ctx,
    { at, stage: STAGES[0], year: 1, schoolType: k.school.type, regular: false, zoneYears: 0, player: before.player, rng: k.rng },
    label
  );
  deq(after.rng, res.rng, label + '：乱数');
}

const CHECKS = { spin: checkSpin, playTournament: checkTournament, draft: checkDraft, chooseSchool: checkChooseSchool, chooseTeammates: checkChooseTeammates };

// ---------------------------------------------------------------------------
// テスト
// ---------------------------------------------------------------------------

test('配線：6段階 × 3モードで、step の結果が規則の関数を単体で呼んだ結果と同じ（チームメイト +15%）', () => {
  const count = {};
  const add = (key) => (count[key] = (count[key] || 0) + 1);
  const uniTypes = {};
  for (const mode of MODES) {
    uniTypes[mode] = new Set();
    for (let i = 0; i < SEEDS_PER_MODE; i++) {
      const seed = 7000 + i;
      const steps = playLog(seed, mode, i % 3 !== 0);
      for (const x of steps) {
        const check = CHECKS[x.action.type];
        if (!check) continue;
        assert.equal(x.before.teammateBonus, BONUS);
        if (x.before.mode !== null) assert.equal(x.before.mode, mode);
        const stage = x.action.type === 'chooseSchool' ? x.before.pending.stage : x.before.career ? x.before.career.stage : '-';
        const label = mode + ' seed ' + seed + ' ' + stage + ' ' + (x.before.career ? x.before.career.year + '年 ' : '') + x.action.type;
        check({ before: x.before, action: x.action, events: x.events, after: x.after, mode }, label);
        add(mode + ':' + stage + ':' + x.action.type);
        if (x.action.type === 'playTournament' && stage === 'university') uniTypes[mode].add(x.before.career.school.type);
      }
    }
  }

  // 6段階 × 3モードのそれぞれで、スピン・大会（ドラフト・進学先選び）を十分な回数確かめた
  const short = [];
  for (const mode of MODES) {
    for (const stage of STAGES) {
      const need = { spin: 20, playTournament: 10 };
      if (C.timeline.stages[stage].draft) need.draft = 5;
      if (C.timeline.stages[stage].chooseSchool) need.chooseSchool = 5;
      for (const type of Object.keys(need)) {
        const got = count[mode + ':' + stage + ':' + type] || 0;
        if (got < need[type]) short.push(mode + ':' + stage + ':' + type + ' ' + got + '回（' + need[type] + '回以上ほしい）');
      }
    }
    // 大学の大会は、普通校以外の種類でも確かめた
    assert.ok([...uniTypes[mode]].filter((t) => t !== C.schools.alwaysOffered).length >= 2, mode + ' の大学の種類: ' + [...uniTypes[mode]]);
  }
  deq(short, [], '回数の足りない組');
});

test('配線：チームメイトなし（成長ボーナス0）でも同じように一致する（通常モード）', () => {
  for (let i = 0; i < 10; i++) {
    const seed = 9100 + i;
    const opts = { seed, mode: 'normal', policy: 'random' };
    let state = E.newGame({ seed, now: 0 }).state;
    while (state.phase !== 'result') {
      const action = SIM.autoAction(state, opts);
      const r = E.step(state, action);
      if (action.type === 'spin') {
        const c = state.career;
        const schoolMult = core.school.practiceMult({ schoolType: c.school.type, regular: c.regular, luck: c.luck }, C);
        const exp = core.slot.spin({ player: state.player, mode: 'normal', stage: c.stage, year: c.year, zone: c.zoneYears > 0, schoolMult, teammateBonus: 0 }, state.rng, C);
        deq(r.events.slice(0, exp.events.length), exp.events, 'seed ' + seed);
        assert.equal(exp.events[0].multParts.teammates, 1);
      }
      state = r.state;
    }
  }
});
