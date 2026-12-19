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
// 高校・大学のドラフトのあとの選択（M6、D-054）で入団・引退を選ぶと、その先の段階に進まない。そこで3回に2回のプレイでは、
// 選択で「指名を拒否して進む」「進む」（options の2つ目）を選び、大学・社会人まで進める（3回に1回は高校のドラフトだけ。
// 大学の4つの選択も通すため）。M5 までは指名漏れになるよう乱数を差し替えていたが、M6 では拒否して進めるので要らない。
// 残りのプレイは random（options から1つ）。
// ドラフト（checkDraft）とドラフトのあとの選択（checkDecideDraft）も、関数を単体で呼んだ結果と比べる：
//   - draft：core.draft.decide → 高校・大学は core.draft.choicePending の局面で止まる（乱数は decide のあと）。
//     社会人は選択なしで draftDecision（auto）→（指名なら core.draft.applyJoinBonus）→ gameEnded
//   - decideDraft：join は applyJoinBonus と toSavedPlayer、refuse・continue は routeDecided と次の段階の候補
//     （core.school.rollOffers。乱数は選択の前の state のもの）、retire は保存しない
//
// T-310：段階の終わり（その段階の最後の spin か playTournament）も同じ考え方で確かめる（checkEndStage）。
// 期待は操作の前の state から組み立てる（docs/api.md 7節「年の終わり」、D-026）：
//   - core.milestone.run({ player, stage, year: 最終学年, schoolType: その段階の学校の種類,
//       inherit: core.teammates.inheritHook(操作の前の teammates, stage, 最終学年) })（克服 → ひらめき → 継承）
//   - core.milestone.revealGrowthType → core.tournament.endStage（stageEnded）→ ドラフトか、次の段階の候補
//   - 操作のあとの player・teammates（継承の印）・最後の段階の記録・乱数
// 引数の違いが結果に出ない回もあるので、「引数をずらすと milestone.run の結果が変わる回」の回数の下限を確かめる
// （貧乏校 → 'public'、継承の stage・year のずれ、ひらめきの year のずれ）。
// 継承が起きるように、2回に1回のプレイはチームメイト（TEAMMATES）を連れていく
//
// M9（T-910、D-074〜D-078）：立場（role）で練習の倍率と大会の出場を引く（core.school.practiceMult・tournament.entry の role、
// tournament.play の role）。社会人の最終年でない年の終わり（checkYearEnd）：ドラフトのある学年（高卒社会人の3・4年目）は
// draft（final: false）で止まり、ほかは core.draft.releaseCheck（判定する学年だけ）→ 戦力外なら stageEnded → gameEnded。
// ドラフト（checkDraft）は pending の year・age（core.draft.ageAt）と final で decide を呼ぶ。社会人の指名漏れは、最後なら
// 引退（lastDraft）、途中なら releaseCheck → 戦力外の引退か core.draft.continuePending。decideDraft の continue（高卒社会人）
// は同じ段階の次の年の始め、retire は段階の途中なら stageEnded → gameEnded
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');

const Dopa = loadEngine();
const C = Dopa.config;
const core = Dopa.core;
const E = Dopa.engine;
const SIM = Dopa.sim;
const MODES = Object.keys(C.modes);
const STAGES = Object.keys(C.timeline.stages);
// 0 より大きければ、チームメイトの効き目が結果に出る。M16（T-1601、D-184）：bonusCap は null（上限なし）になったので、
// M15 までの上限の値（+15%）を数で書く
const BONUS = 0.15;
const SEEDS_PER_MODE = 90;
// M15（T-1501）：回数が足りない組があるときに seed を足す上限（1モードあたり。上の本体のテスト）
const SEEDS_MAX = 600;
const STEER_TRIES = 400; // 指名漏れを探すときに乱数を差し替える回数の上限
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);
const POOR = 'poor'; // 貧乏校（ひらめき2倍）の識別子。schools.types にあることはテストで確かめる

// チームメイト（継承の候補になる特殊能力を持たせる。野手・投手の両方の「〇〇の才」とレア能力）
const TEAMMATES = [
  makeSaved(C, { id: 'pwire01', name: '先輩一', position: 'short', abilities: ['bigStage', 'practiceDemon', 'talent:power', 'talent:velocity'] }),
  makeSaved(C, { id: 'pwire02', name: '先輩二', kind: 'pitcher', abilities: ['zoneBody', 'limitless', 'talent:control', 'talent:contact'] }),
  makeSaved(C, { id: 'pwire03', name: '先輩三', position: 'first', abilities: ['scoutFavorite', 'reliableSenior', 'talent:speed', 'talent:stamina'] }),
];

const lastRecord = (s) => s.career.stages[s.career.stages.length - 1];
const overallOf = (player) => core.draft.overall(player.stats);
const spinsOf = (stage) => C.timeline.stages[stage].spins;

// ---------------------------------------------------------------------------
// 1プレイを記録する（必要なら高校・大学のドラフトで指名漏れを選ぶ）
// ---------------------------------------------------------------------------

function playLog(seed, mode, steer, teammates) {
  const opts = { seed, mode, teammateBonus: BONUS, policy: 'random', teammates };
  let state = E.newGame({ seed, now: 0, teammateBonus: BONUS }).state;
  const steps = [];
  for (let i = 0; state.phase !== 'result'; i++) {
    if (i > 200) throw new Error('終わらない');
    let action = SIM.autoAction(state, opts);
    // 進める：拒否して進む・進む（options の2つ目）。steer が 'high' なら高校のドラフトだけ（大学は random）
    if (steer && action.type === 'decideDraft' && (steer === 'all' || state.pending.kind === steer)) {
      action = { type: 'decideDraft', choice: state.pending.options[1] };
    }
    const r = E.step(state, action);
    steps.push({ before: state, action, events: r.events, after: r.state });
    state = r.state;
  }
  return steps;
}

// ---------------------------------------------------------------------------
// 操作ごとの期待値（関数を単体で呼ぶ）
// ---------------------------------------------------------------------------

// 年の始め：events[at] が yearStarted、続きが core.school.yearStart の events と同じ。戻り値はそのあとの乱数。
// M9 の追加（T-918）：regularCheck には prevRole（y.prevRole。段階の最初の年は null）が足される
// M9 の追加（T-921）：regularCheck には roleChances（判定の前の立場の確率）も足される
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
  const prevRole = y.prevRole === undefined ? null : y.prevRole;
  // M9 の追加（T-921）：regularCheck には roleChances（engine.roleChances にスピンの前の総合を渡した値）も足される
  // M15（D-168 (3)）：その学年・そのプレイのモードの値
  const roleChances = core.school.roleChances(overallOf(y.player), y.schoolType, y.stage, C, { year: y.year, mode: ctx.mode });
  // M13 の追加（T-1306、W5・D-122）：zone の end には summary（そのゾーンの成果 career.zoneRun の写し）が足される。
  // enter で成果を新しくし、end で null に戻す
  let run = zoneRunBefore(ctx);
  const expected = res.events.map((e) => {
    if (e.type === 'regularCheck') return Object.assign({}, e, { prevRole, roleChances });
    if (e.type === 'zone' && e.status === 'enter') run = core.zone.newRun();
    if (e.type === 'zone' && e.status === 'end') {
      const summary = core.zone.summaryOf(run);
      run = null;
      return Object.assign({}, e, { summary });
    }
    return e;
  });
  deq(ctx.events.slice(y.at + 1, y.at + 1 + res.events.length), expected, label + '：年の始めの events（school.yearStart）');
  if (ctx.after.phase === 'spin') deq(ctx.after.career.zoneRun, run, label + '：ゾーンの成果（career.zoneRun）');
  return res;
}

// 年の始めの前のゾーンの成果（M13、W5）：操作の前の career.zoneRun に、スピンならそのスピンの分を足した値
function zoneRunBefore(ctx) {
  const c = ctx.before.career;
  const run = c && c.zoneRun ? c.zoneRun : null;
  if (run && ctx.action.type === 'spin' && c.zoneYears > 0) return core.zone.addSpin(run, ctx.events[0], C);
  return run;
}

// スピンか大会のあと、同じ段階の次の年に進んだとき：年の始めと、操作のあとの state
function checkNextYear(ctx, c, player, rng, at, label) {
  const res = checkYearStart(
    ctx,
    { at, stage: c.stage, year: c.year + 1, schoolType: c.school.type, regular: c.regular, zoneYears: c.zoneYears, player, rng, prevRole: c.role },
    label + '：次の年'
  );
  deq(ctx.after.rng, res.rng, label + '：乱数');
  deq(ctx.after.player, player, label + '：選手');
  assert.equal(ctx.after.career.regular, res.regular, label);
  assert.equal(ctx.after.career.role, res.role, label);
  assert.equal(ctx.after.career.zoneYears, res.zoneYears, label);
}

// 戦力外の引退（M9）：stageEnded（core.tournament.endStage）→ gameEnded（reason: 'released'）
function checkReleasedEnd(ctx, record, rc, at, label) {
  const { events, after } = ctx;
  const ended = core.tournament.endStage(record, C);
  deq(events[at], ended.event, label + '：途中の stageEnded');
  deq(lastRecord(after), ended.record, label + '：段階の記録');
  const d = lastDraftOf(after.career.stages);
  deq(events[at + 1], { type: 'gameEnded', ending: 'retired', saved: false, route: d.kind, drafted: false, draftRank: null, reason: 'released', release: rc }, label);
  assert.equal(events.length, at + 2, label);
  assert.equal(after.ending.reason, 'released', label);
  deq(after.ending.release, rc, label);
  assert.equal(after.result, null, label);
  ctx.tally('released:' + rc.stage + ':' + rc.year);
}

function lastDraftOf(stages) {
  for (let i = stages.length - 1; i >= 0; i--) if (stages[i].draft) return stages[i].draft;
  return null;
}

// スピンか大会のあとの年の終わり（M9）。record はその年のあとの段階の記録
function checkYearEnd(ctx, c, player, rng, record, at, label) {
  const { events, after, mode } = ctx;
  const st = C.timeline.stages[c.stage];
  if (c.year >= st.spins) return checkEndStage(ctx, c, player, rng, record, at, label);
  if (st.draft && st.draftYears.includes(c.year)) {
    // 段階の途中のドラフト（高卒社会人の3・4年目）
    assert.equal(events.length, at, label + '：途中のドラフトの前に余分な event がない');
    deq(after.pending, { type: 'draft', kind: st.draft, age: core.draft.ageAt(c.stage, c.year, C), year: c.year, final: false }, label + '：途中のドラフト');
    deq(after.rng, rng, label + '：乱数');
    ctx.tally('midDraft:' + c.year);
    return;
  }
  const rc = core.draft.releaseCheck({ stage: c.stage, year: c.year, overall: overallOf(player), mode }, C);
  if (rc) {
    deq(events[at], Object.assign({ type: 'releaseCheck' }, rc), label + '：releaseCheck（draft.releaseCheck）');
    at++;
    const rec = json(record);
    rec.years[rec.years.length - 1].release = rc;
    if (rc.released) return checkReleasedEnd(ctx, rec, rc, at, label);
    ctx.tally('kept:' + c.stage + ':' + c.year);
  }
  checkNextYear(ctx, c, player, rng, at, label);
}

function checkSpin(ctx, label) {
  const { before, events, after, mode } = ctx;
  const c = before.career;
  const schoolMult = core.school.practiceMult({ schoolType: c.school.type, role: c.role, luck: c.luck }, C);
  assert.equal(c.regular, c.role === 'regular', label + '：regular は role と同じ');
  const exp = core.slot.spin(
    {
      player: before.player,
      mode,
      stage: c.stage,
      year: c.year,
      zone: c.zoneYears > 0,
      schoolMult,
      teammateBonus: BONUS,
      schoolType: c.school.type,
      role: c.role,
      luck: c.luck,
    },
    before.rng,
    C
  );
  // M12（T-1201、Z1）：game の spin は slot.spin の spin イベントにスピンの前の career.zoneYears を足す（乱数は引かない）
  exp.events[0] = Object.assign({}, exp.events[0], { zoneYears: c.zoneYears });
  deq(events.slice(0, exp.events.length), exp.events, label + '：spin の events（slot.spin ＋ zoneYears）');
  // 念のため：倍率の内訳にモードとチームメイトが入っている
  assert.equal(exp.events[0].multParts.teammates, 1 + BONUS, label);
  assert.equal(exp.events[0].multParts.mode, C.modes[mode].growthMult, label);

  const entry = core.tournament.entry({ schoolType: c.school.type, stage: c.stage, year: c.year, role: c.role }, C);
  if (entry.ok) {
    const n = core.tournament.names(c.stage, C);
    deq(
      after.pending,
      { type: 'playTournament', stage: c.stage, year: c.year, format: n.format, title: n.title, localName: n.localName, nationalName: n.nationalName, role: c.role },
      label
    );
    ctx.tally('tournamentRole:' + c.role);
    // M7（D-063）：大学・社会人はリーグ戦、小学・中学・高校はトーナメント
    assert.equal(after.pending.format, C.tournament.names[c.stage].format, label + '：format');
    assert.equal(after.pending.title, C.tournament.names[c.stage].title, label + '：title');
    deq(after.rng, exp.rng, label + '：乱数');
    deq(after.player, exp.player, label + '：選手');
    return;
  }
  let at = exp.events.length;
  if (entry.event) {
    deq(events[at], entry.event, label + '：tournamentSkipped');
    at++;
  }
  const record = json(lastRecord(before));
  record.years[record.years.length - 1].injured = exp.events[0].injured;
  checkYearEnd(ctx, c, exp.player, exp.rng, record, at, label);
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
      role: c.role,
    },
    before.rng,
    C
  );
  deq(events[0], exp.event, label + '：tournament の event（tournament.play）');
  assert.equal(exp.event.role, c.role, label);
  // M14（X5、D-151 (4)）：突破があれば tournament のすぐあとに breakthrough、その年の YearRecord.breakthrough に能力の配列
  const record = json(core.tournament.recordResult(lastRecord(before), exp.event.tier));
  let at = 1;
  if (exp.breakthrough) {
    deq(events[1], exp.breakthrough, label + '：breakthrough の event（tournament.play）');
    record.years[record.years.length - 1].breakthrough = exp.breakthrough.stats.slice();
    ctx.tally('breakthrough');
    at = 2;
  } else {
    assert.ok(!events[1] || events[1].type !== 'breakthrough', label + '：突破がないのに breakthrough');
  }
  checkYearEnd(ctx, c, exp.player, exp.rng, record, at, label);
}

// 段階の終わり（T-310）。c は操作の前の career、player・rng・record はその段階の最後の操作（スピンか大会）のあと、
// at は events の中で段階の終わりが始まる位置。ctx.tally(key) で、確かめた場面を数える
function checkEndStage(ctx, c, player, rng, record, at, label) {
  const { before, events, after } = ctx;
  const stage = c.stage;
  const year = c.year;
  assert.equal(year, spinsOf(stage), label + '：最終学年');
  const input = { player, stage, year, schoolType: c.school.type, inherit: core.teammates.inheritHook(before.teammates, stage, year) };
  const m = core.milestone.run(input, rng, C);
  deq(events.slice(at, at + m.events.length), m.events, label + '：節目の events（milestone.run）');
  at += m.events.length;
  const g = core.milestone.revealGrowthType(m.player, stage, C);
  if (g.event) {
    deq(events[at], g.event, label + '：growthTypeRevealed');
    at++;
  }
  const ended = core.tournament.endStage(record, C);
  deq(events[at], ended.event, label + '：stageEnded');
  at++;
  assert.equal(events.length, at, label + '：段階の終わりのあとに余分な event がない');
  deq(after.player, g.player, label + '：段階の終わりの選手');
  deq(after.teammates, m.teammates !== undefined ? m.teammates : before.teammates, label + '：チームメイト（継承の印）');
  deq(lastRecord(after), ended.record, label + '：段階の記録');
  deq(after.career.stages.slice(0, -1), before.career.stages.slice(0, -1), label + '：前の段階の記録');

  const kind = C.timeline.stages[stage].draft;
  if (kind) {
    deq(after.pending, { type: 'draft', kind, age: core.draft.ageAt(stage, year, C), year, final: true }, label + '：ドラフト待ち');
    deq(after.rng, m.rng, label + '：乱数');
  } else {
    const list = C.timeline.commonStages;
    const next = list[list.indexOf(stage) + 1];
    assert.ok(next, label + '：次の段階');
    const offers = core.school.rollOffers({ stage: next, overall: overallOf(g.player), mode: ctx.mode }, m.rng, C);
    deq(after.pending, { type: 'chooseSchool', stage: next, offers: offers.offers }, label + '：次の段階の候補（school.rollOffers）');
    deq(after.rng, offers.rng, label + '：乱数');
  }

  // 数える：段階の終わり、節目、継承・ひらめきが起きた回と、引数をずらすと milestone.run の結果が変わる回
  const tally = ctx.tally;
  tally(ctx.mode + ':' + stage + ':endStage');
  if (!core.milestone.isMilestone(stage, C)) return;
  tally('milestone:' + c.school.type);
  const got = m.events.filter((e) => e.type === 'abilityGained');
  if (got.some((e) => e.source === 'inherit')) tally('inherit:' + stage);
  if (got.some((e) => e.source === 'inspiration')) tally('inspiration');
  const differs = (over) => JSON.stringify(json(core.milestone.run(Object.assign({}, input, over), rng, C))) !== JSON.stringify(json(m));
  if (c.school.type === POOR && differs({ schoolType: C.schools.alwaysOffered })) tally('sensitive:poorSchool');
  const otherStage = C.acquisition.milestoneStages.find((x) => x !== stage);
  if (differs({ inherit: core.teammates.inheritHook(before.teammates, otherStage, year) })) tally('sensitive:inheritStage');
  if (differs({ inherit: core.teammates.inheritHook(before.teammates, stage, year + 1) })) tally('sensitive:inheritYear');
  if (differs({ inherit: core.teammates.inheritHook(before.teammates, stage, year - 1) })) tally('sensitive:inheritYearMinus');
  if (differs({ year: year - 1 })) tally('sensitive:milestoneYear');
}

// 入団して終わる：draftBonus（core.draft.applyJoinBonus）→ gameEnded。after.result は toSavedPlayer
function checkJoined(ctx, d, at, label) {
  const { before, events, after, mode } = ctx;
  const bonus = core.draft.applyJoinBonus({ player: before.player, rank: d.rank, mode }, C);
  deq(events[at], bonus.event, label + '：draftBonus（draft.applyJoinBonus）');
  deq(after.player.stats, bonus.player.stats, label + '：入団時の伸びのあとの能力');
  deq(events[at + 1], { type: 'gameEnded', ending: 'joined', saved: true, route: d.kind, drafted: true, draftRank: d.rank, reason: 'joined', release: null }, label);
  assert.equal(events.length, at + 2, label);
  assert.equal(after.phase, 'result', label);
  assert.equal(after.ending.type, 'joined', label);
  assert.equal(after.ending.joinGrowth, bonus.event.growth, label + '：ending.joinGrowth は draftBonus の growth（D-059）');
  deq(after.result, core.save.toSavedPlayer(after, C), label + '：保存データ');
  assert.equal(after.result.drafted, true);
}

// 引退して終わる：gameEnded。保存しない。reason・release は M9
function checkRetired(ctx, d, at, label, reason, release) {
  const { events, after, before } = ctx;
  deq(events[at], { type: 'gameEnded', ending: 'retired', saved: false, route: d.kind, drafted: false, draftRank: null, reason, release: release || null }, label);
  assert.equal(after.ending.reason, reason, label);
  assert.equal(events.length, at + 1, label);
  assert.equal(after.phase, 'result', label);
  assert.equal(after.result, null, label + '：引退は保存しない');
  assert.equal(after.ending.type, 'retired', label);
  assert.equal(after.ending.joinGrowth, null, label);
  deq(after.player, before.player, label + '：能力は変わらない');
}

function checkDraft(ctx, label) {
  const { before, events, after, mode, tally } = ctx;
  const stage = before.career.stage;
  const year = before.career.year;
  const st = C.timeline.stages[stage];
  const kind = st.draft;
  assert.ok(kind, label + '：ドラフトのある段階');
  const final = year === st.spins;
  const age = core.draft.ageAt(stage, year, C);
  deq(before.pending, { type: 'draft', kind, age, year, final }, label);
  const exp = core.draft.decide({ kind, mode, player: before.player, record: lastRecord(before), year, age }, before.rng, C);
  deq(events.slice(0, exp.events.length), exp.events, label + '：draft の events（draft.decide）');
  deq(after.rng, exp.rng, label + '：乱数（ドラフトのあとは引かない）');
  assert.equal(exp.result.line, core.draft.line(kind, mode, age, C), label + '：年齢ごとのライン');
  if (core.draft.hasChoice(kind, C)) {
    deq(lastRecord(after).draft, exp.record.draft, label + '：記録');
    assert.equal(events.length, 1, label);
    assert.equal(after.phase, 'draftChoice', label);
    deq(after.pending, core.draft.choicePending(exp.result, overallOf(before.player), mode, C), label + '：選択の局面（draft.choicePending）');
    return;
  }
  // 社会人：指名なら入団。最後のドラフトの指名漏れは引退（D-053・D-054）。M9：途中の指名漏れは戦力外の判定
  const d = exp.result;
  tally('workDraft:' + kind + ':' + age + ':' + (d.drafted ? 'drafted' : 'undrafted'));
  if (!d.drafted && !final) {
    const rc = core.draft.releaseCheck({ stage, year, overall: overallOf(before.player), mode }, C);
    deq(events[1], Object.assign({ type: 'releaseCheck' }, rc), label + '：途中の指名漏れの releaseCheck');
    if (!rc.released) {
      assert.equal(events.length, 2, label);
      assert.equal(after.phase, 'draftChoice', label);
      deq(after.pending, core.draft.continuePending(exp.result, overallOf(before.player), rc, C), label + '：続けるかの局面（draft.continuePending）');
      deq(lastRecord(after).draft, exp.record.draft, label + '：記録');
      tally('midUndrafted:kept');
      return;
    }
    deq(events[2], { type: 'draftDecision', kind, choice: 'retire', drafted: false, rank: null, auto: true, year }, label + '：戦力外の自動の引退');
    const rec = json(exp.record);
    rec.draft.decision = 'retire';
    rec.drafts[rec.drafts.length - 1].decision = 'retire';
    rec.years[rec.years.length - 1].release = rc;
    tally('midUndrafted:released');
    return checkReleasedEnd(ctx, rec, rc, 3, label);
  }
  const choice = d.drafted ? 'join' : 'retire';
  deq(lastRecord(after).draft, Object.assign({}, exp.record.draft, { decision: choice }), label + '：記録');
  deq(events[1], { type: 'draftDecision', kind, choice, drafted: d.drafted, rank: d.rank, auto: true, year }, label + '：自動の選択');
  if (d.drafted) checkJoined(ctx, d, 2, label);
  else checkRetired(ctx, d, 2, label, 'lastDraft', null);
  tally('auto:' + choice);
}

function checkDecideDraft(ctx, label) {
  const { before, action, events, after, tally } = ctx;
  const p = before.pending;
  const d = lastRecord(before).draft;
  assert.equal(p.type, 'decideDraft', label);
  assert.ok(p.options.includes(action.choice), label);
  assert.equal(d.decision, null, label + '：選ぶ前は null');
  deq(events[0], { type: 'draftDecision', kind: d.kind, choice: action.choice, drafted: d.drafted, rank: d.rank, auto: false, year: d.year }, label);
  deq(lastRecord(after).draft, Object.assign({}, d, { decision: action.choice }), label + '：記録');
  tally('choice:' + d.kind + ':' + action.choice);
  if (action.choice === 'join') return checkJoined(ctx, d, 1, label);
  if (p.nextRoute === null) {
    // M9：高卒社会人の3・4年目の指名漏れ。retire は段階の途中で終わる（stageEnded → gameEnded）、continue は次の年
    const c = before.career;
    assert.equal(p.nextYear, c.year + 1, label);
    if (action.choice === 'retire') {
      const rec = json(lastRecord(before));
      rec.draft.decision = 'retire';
      rec.drafts[rec.drafts.length - 1].decision = 'retire';
      const ended = core.tournament.endStage(rec, C);
      deq(events[1], ended.event, label + '：途中の stageEnded');
      deq(lastRecord(after), ended.record, label + '：段階の記録');
      return checkRetired(ctx, d, 2, label, 'quit', null);
    }
    checkNextYear(ctx, c, before.player, before.rng, 1, label);
    assert.equal(after.career.stage, c.stage, label + '：同じ段階');
    deq(after.career.school, c.school, label + '：所属は変わらない');
    return;
  }
  if (action.choice === 'retire') return checkRetired(ctx, d, 1, label, 'quit', null);
  // 拒否して進む・進む：進む先は総合で決まる。拒否しても伸びない
  const ov = overallOf(before.player);
  const route = core.draft.nextRoute(d.kind, ov, C);
  assert.equal(route.next, p.nextRoute, label);
  deq(events[1], { type: 'routeDecided', from: d.kind, next: route.next, overall: ov, threshold: route.threshold, reason: action.choice === 'refuse' ? 'refused' : 'undrafted' }, label);
  assert.equal(events.length, 2, label);
  const offers = core.school.rollOffers({ stage: route.next, overall: ov, mode: ctx.mode }, before.rng, C);
  deq(after.pending, { type: 'chooseSchool', stage: route.next, offers: offers.offers }, label + '：次の段階の候補（school.rollOffers）');
  deq(after.rng, offers.rng, label + '：乱数');
  deq(after.player, before.player, label + '：拒否・進むでは伸びない');
  assert.equal(after.result, null);
  assert.equal(after.ending, null);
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

const CHECKS = {
  spin: checkSpin,
  playTournament: checkTournament,
  draft: checkDraft,
  decideDraft: checkDecideDraft,
  chooseSchool: checkChooseSchool,
  chooseTeammates: checkChooseTeammates,
};

// ---------------------------------------------------------------------------
// テスト
// ---------------------------------------------------------------------------

test('配線：6段階 × 3モードで、step の結果が規則の関数を単体で呼んだ結果と同じ（チームメイト +15%、段階の終わりを含む）', () => {
  const count = {};
  const add = (key) => (count[key] = (count[key] || 0) + 1);
  const uniTypes = {};
  const nextSeed = {};
  // mode の i 番目の seed を1プレイ確かめる
  const runSeed = (mode, i) => {
    const seed = 7000 + i;
    const withMates = i % 2 === 1;
    const steps = playLog(seed, mode, [null, 'all', 'high'][i % 3], withMates ? TEAMMATES : []);
    for (const x of steps) {
      const check = CHECKS[x.action.type];
      if (!check) continue;
      assert.equal(x.before.teammateBonus, BONUS);
      if (x.before.mode !== null) assert.equal(x.before.mode, mode);
      const stage = x.action.type === 'chooseSchool' ? x.before.pending.stage : x.before.career ? x.before.career.stage : '-';
      const label = mode + ' seed ' + seed + ' ' + stage + ' ' + (x.before.career ? x.before.career.year + '年 ' : '') + x.action.type;
      if (x.before.career) assert.equal(x.before.teammates.length, withMates ? TEAMMATES.length : 0, label);
      check({ before: x.before, action: x.action, events: x.events, after: x.after, mode, tally: add }, label + (withMates ? '（チームメイトあり）' : ''));
      add(mode + ':' + stage + ':' + x.action.type);
      if (x.action.type === 'playTournament' && stage === 'university') uniTypes[mode].add(x.before.career.school.type);
    }
  };
  for (const mode of MODES) {
    uniTypes[mode] = new Set();
    for (nextSeed[mode] = 0; nextSeed[mode] < SEEDS_PER_MODE; nextSeed[mode]++) runSeed(mode, nextSeed[mode]);
  }

  // 6段階 × 3モードのそれぞれで、スピン・大会（ドラフト・進学先選び）を十分な回数確かめた（モードごとの不足）
  const modeShort = (mode) => {
    const short = [];
    for (const stage of STAGES) {
      // M9：高卒社会人は3・4年目の入団と戦力外で5年目の終わりまで来る人が少ないので、5年目の終わりは3モードの合計で確かめる（下）
      const need = { spin: 20, playTournament: 10, endStage: stage === 'workHigh' ? 0 : 10 };
      if (C.timeline.stages[stage].draft) need.draft = 5;
      if (C.timeline.stages[stage].draft && core.draft.hasChoice(C.timeline.stages[stage].draft, C)) need.decideDraft = 5;
      if (C.timeline.stages[stage].chooseSchool) need.chooseSchool = 5;
      for (const type of Object.keys(need)) {
        const got = count[mode + ':' + stage + ':' + type] || 0;
        if (got < need[type]) short.push(mode + ':' + stage + ':' + type + ' ' + got + '回（' + need[type] + '回以上ほしい）');
      }
    }
    return short;
  };
  // 段階の終わり（T-310）：貧乏校の節目と継承を十分な回数確かめ、引数をずらすと結果が変わる回が十分にある
  const needEnd = {
    'milestone:poor': 50,
    'sensitive:poorSchool': 10,
    inspiration: 50,
    'sensitive:inheritStage': 50,
    'sensitive:inheritYear': 50,
    'sensitive:inheritYearMinus': 50,
    'sensitive:milestoneYear': 50,
  };
  for (const stage of C.acquisition.milestoneStages) needEnd['inherit:' + stage] = 5;
  // ドラフトのあとの選択（M6）：高校・大学の4つの選択と、社会人の自動の入団・引退をすべて通った
  for (const kind of ['high', 'university']) for (const c of ['join', 'refuse', 'retire', 'continue']) needEnd['choice:' + kind + ':' + c] = 3;
  needEnd['auto:join'] = 5;
  needEnd['auto:retire'] = 5;
  // M9：ベンチ入りの大会、高卒社会人の途中のドラフト（21・22歳）と続ける・やめる・戦力外、ドラフトのない年の戦力外と残留
  needEnd['tournamentRole:bench'] = 5;
  needEnd['midDraft:3'] = 5;
  needEnd['midDraft:4'] = 3;
  needEnd['choice:workHigh:continue'] = 3;
  needEnd['choice:workHigh:retire'] = 3;
  needEnd['midUndrafted:kept'] = 5;
  needEnd['kept:workHigh:1'] = 5;
  needEnd['kept:workUniv:1'] = 5;
  needEnd['released:workHigh:1'] = 3;
  needEnd['workHighFinalEnd'] = 3;
  const endShort = () => {
    count.workHighFinalEnd = MODES.reduce((a, mode) => a + (count[mode + ':workHigh:endStage'] || 0), 0);
    const short = [];
    for (const key of Object.keys(needEnd)) {
      const got = count[key] || 0;
      if (got < needEnd[key]) short.push(key + ' ' + got + '回（' + needEnd[key] + '回以上ほしい）');
    }
    return short;
  };

  // M15（T-1501）：回数が足りない組があれば、そのモード（全体の不足ならすべてのモード）の seed を足して確かめ続ける
  // （M15 で小学の大会・超接待の寄せ方が入り、高卒社会人まで来る人が減った。調整で値が動いても確かめる回数を保つ）。
  // 1モードあたり SEEDS_MAX まで
  for (let round = 0; round < SEEDS_MAX - SEEDS_PER_MODE; round++) {
    const global = endShort().length > 0;
    const modes = MODES.filter((m) => global || modeShort(m).length > 0);
    if (modes.length === 0) break;
    for (const mode of modes) runSeed(mode, nextSeed[mode]++);
  }

  // M14（X5）：突破の event を step と tournament.play の両方で確かめた回がある（通常モードの上位だけに起きる）
  assert.ok((count.breakthrough || 0) >= 1, '突破を確かめた回がない');
  const short = [];
  for (const mode of MODES) {
    for (const x of modeShort(mode)) short.push(x);
    // 大学の大会は、普通校以外の種類でも確かめた
    assert.ok([...uniTypes[mode]].filter((t) => t !== C.schools.alwaysOffered).length >= 2, mode + ' の大学の種類: ' + [...uniTypes[mode]]);
  }
  assert.ok(C.schools.types[POOR] && C.schools.types[POOR].inspirationMult > 1, '貧乏校はひらめきの倍率が1より大きい');
  for (const x of endShort()) short.push(x);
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
        const schoolMult = core.school.practiceMult({ schoolType: c.school.type, role: c.role, luck: c.luck }, C);
        const exp = core.slot.spin(
          {
            player: state.player,
            mode: 'normal',
            stage: c.stage,
            year: c.year,
            zone: c.zoneYears > 0,
            schoolMult,
            teammateBonus: 0,
            schoolType: c.school.type,
            role: c.role,
            luck: c.luck,
          },
          state.rng,
          C
        );
        exp.events[0] = Object.assign({}, exp.events[0], { zoneYears: c.zoneYears }); // M12（T-1201、Z1）
        deq(r.events.slice(0, exp.events.length), exp.events, 'seed ' + seed);
        assert.equal(exp.events[0].multParts.teammates, 1);
      }
      state = r.state;
    }
  }
});
