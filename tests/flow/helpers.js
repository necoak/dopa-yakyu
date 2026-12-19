'use strict';
// 通しプレイの自動テスト（T-108 の検証で作り始めた。T-304 の前段）の道具。
// エンジンとは別の乱数（xorshift）で「ランダムな操作」を作り、1プレイを最後まで進めながら
// 各 step ごとに不変の性質を調べる。違反は例外（assert）で報告する。
// M6（D-053〜D-058）：ドラフトのあとに選択（draftChoice 局面、decideDraft の行動）があり、入団したときだけ保存する。
// random の方針は、ドラフトのあとの選択もテスト側の乱数で選ぶ（入団・拒否・やめる・進むの4通りすべてを通る）。
// M9（D-074〜D-078）：立場（レギュラー・ベンチ入り・ベンチ外）、高卒社会人の最長5年と3・4・5年目の毎年のドラフト（段階の途中の
//   ドラフト。stageEnded は出ない）、戦力外（releaseCheck。ドラフトのない年とドラフトのあと）、3・4年目の「やめる／続ける」、
//   終わり方の理由（joined・quit・lastDraft・released）。T-911 で通しプレイの道具をこの流れに合わせた。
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
// M9：社会人の年の終わり。戦力外の判定（releaseCheck）のあとは、残れば次の年の始め、戦力外なら stageEnded → gameEnded
const RELEASE_TAIL = '( releaseCheck( ' + YEAR_START + '| stageEnded gameEnded))';
const GRAMMAR = {
  chooseMode: '^modeChosen$',
  createPlayer: '^playerCreated( geniusRevealed)?( abilityGained)*$',
  chooseTeammates: '^teammatesJoined stageStarted ' + YEAR_START + '$',
  chooseSchool: '^stageStarted ' + YEAR_START + '$',
  // spin：大会のある年は spin と能力の獲得で止まる。ないときは出られない通知と年の終わり。
  // 年の終わりは、次の年の始め / 段階の終わり / （M9）社会人の戦力外の判定 / （M9）段階の途中のドラフト待ち（何も出ない）
  spin: '^spin' + GAINS + '( tournamentSkipped)?( ' + YEAR_START + '|' + STAGE_END + '|' + RELEASE_TAIL + ')?$',
  // M14（X5、D-151 (4)）：突破（breakthrough）は tournament のすぐあと、年の終わりのイベントより前
  playTournament: '^tournament( breakthrough)?( ' + YEAR_START + '|' + STAGE_END + '|' + RELEASE_TAIL + ')?$',
  // draft：高校・大学は draft だけで draftChoice に止まる。社会人は選択なしで、続けて自動の選択（draftDecision）と終わり。
  // M9：高卒社会人の3・4年目の指名漏れは releaseCheck → 残れば draftChoice で止まる（draft releaseCheck）／戦力外なら
  // draftDecision（自動の引退）→ stageEnded → gameEnded。段階の途中の入団には stageEnded が付かない
  draft: '^draft( draftDecision( draftBonus)? gameEnded| releaseCheck( draftDecision stageEnded gameEnded)?)?$',
  // decideDraft：入団（伸びて終わる）/ やめる（終わる。M9：段階の途中は stageEnded が付く）/ 進む・拒否（次の進路）/
  // （M9）高卒社会人の3・4年目の続ける（次の年の始め）
  decideDraft: '^draftDecision( draftBonus gameEnded| gameEnded| stageEnded gameEnded| routeDecided| ' + YEAR_START + ')$',
  // back（M8、D-070）：1つ前の局面に戻るだけ（events は wentBack の1つ）
  back: '^wentBack$',
  // reroll（M14、X3、D-150）：抽選をやり直す（playerRerolled のあとは createPlayer と同じ並び）
  reroll: '^playerRerolled playerCreated( geniusRevealed)?( abilityGained)*$',
};

function typesOf(events) {
  return events.map((e) => e.type).join(' ');
}

const KNOWN_EVENTS = new Set([
  'modeChosen', 'playerCreated', 'geniusRevealed', 'abilityGained', 'abilityMissed', 'abilityLost', 'teammatesJoined',
  'stageStarted', 'yearStarted', 'regularCheck', 'zone', 'poorLuck', 'spin', 'tournamentSkipped', 'tournament', 'milestone',
  'growthTypeRevealed', 'stageEnded', 'draft', 'draftDecision', 'draftBonus', 'routeDecided', 'gameEnded', 'wentBack', 'releaseCheck',
  'playerRerolled', 'breakthrough',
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

// 状態の上限（モードごとの能力の上限。docs/game-design.md の難易度モードの表）。M14 の X4（T-1405）で接待・超接待も100
// （前は85・75）。config を読まずに企画書の値をここに書いて照らす。通常だけ突破で120まで（BREAKTHROUGH）
const MODE_CAPS = { normal: 100, easy: 100, veryEasy: 100 };

// 能力突破（M14、X5。企画書「改善の反映（M14）」X5、docs/api.md 18.3、D-151）。config を読まずに、企画書の値をここに書いて照らす：
// 突破するのは通常モードだけ、大会の立場がレギュラーのときだけ、段が全国ベスト8（段3。トーナメント）／リーグ優勝（段3。リーグ戦）以上、
// 突破した能力の上限は120。minTier だけは T-1405 の調整で上がりうる（企画書は「全国ベスト4以上」＝段3か段4）ので、範囲で見る
const BREAKTHROUGH = { modes: ['normal'], role: 'regular', cap: 120, minTierRange: [3, 4] };

// 能力ごとの上限（statCapOf と別に、企画書の決まりで書く）：突破した能力は120、ほかはモードの上限（壁）
function capOfStat(player, stat, mode) {
  return (player.breakthroughs || []).includes(stat) ? BREAKTHROUGH.cap : MODE_CAPS[mode];
}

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
  const stats = C.player.stats[before.player.kind];
  const halved = [];
  const capped = [];
  for (const k of stats) {
    // M14（X5）：上限は能力ごと（突破した能力は120。入団時の伸びでは突破しない）
    const cap = capOfStat(before.player, k, mode);
    assert.equal(Dopa.engine.statCapOf(before.player, k, mode), cap, 'statCapOf(' + k + ')');
    const b = before.player.stats[k];
    let g = e.amount * mult;
    if (g > 0 && b >= HIGH_STAT && !limitless) { g /= 2; halved.push(k); }
    let a = b + g;
    if (g > 0 && a > cap) { a = Math.max(b, cap); capped.push(k); }
    assert.ok(Math.abs(e.gains[k] - (a - b)) < 1e-9, k + ' の伸び ' + e.gains[k] + ' / 期待 ' + (a - b));
    assert.ok(e.gains[k] >= 0 && e.gains[k] <= e.amount * mult + 1e-9, k + ' の伸びが量を超えた');
    assert.ok(Math.abs(after.player.stats[k] - a) < 1e-9, k + ' が state に反映されている');
    assert.ok(after.player.stats[k] <= cap + 1e-9, k + ' が能力ごとの上限を超えた');
    assert.equal(JSON.stringify(after.player.breakthroughs), JSON.stringify(before.player.breakthroughs), '入団時の伸びでは突破しない');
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
  const rerollRand = makeRand(opts.seed + 104729);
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
  const detours = { back1: 0, back2: 0, modeAgain: 0, badPhase: 0, jsonCopy: 0, rerolls: 0, rerollRuns: 0, rerollBack: 0, rerollLimit: 0 };
  while (state.phase !== 'result') {
    if (++steps > 200) throw new Error('終わらない: seed ' + opts.seed);
    assertState(Dopa, state, caps);
    // 能力の値を操作する口（M14、T-1404。突破の通しプレイで、能力を壁・上限の近くに置く）。
    // opts.mutate(state, rand)：JSON で写した state を書き換えて返す（返した state も assertState で確かめる）
    if (opts.mutate) {
      state = opts.mutate(json(state), rand);
      assertState(Dopa, state, caps);
    }
    if (opts.back) {
      if (!(state.phase in firstSeen)) firstSeen[state.phase] = JSON.stringify(state);
      state = backDetour(Dopa, state, rand, { firstSeen, doneWith, backChecked, detours, steps });
    }
    // 引き直し（M14、X3）：opts.reroll が true なら、抽選の結果の局面で引き直しをはさむ（rerollDetour）。
    // テスト側の乱数は別に持つので、ほかの操作の並びは変わらない（引き直した選手でゲームが変わるだけ）
    if (opts.reroll) {
      const out = { events: null };
      state = rerollDetour(Dopa, state, rerollRand, { doneWith, detours, caps, back: !!opts.back, out, onStep: opts.onStep });
      // events の通し（log）は、最後に引いた抽選の events だけを createPlayer の行に残す（天才型の演出などを数える assertLog が、最後の選手と合うように）
      if (out.events) {
        const at = log.map((l) => l.action.type).lastIndexOf('createPlayer');
        log[at].events = out.events.filter((e) => e.type !== 'playerRerolled');
      }
    }
    let action = Dopa.sim.autoAction(state, { policy, mode, position, name: opts.name, teammates: opts.teammates || [] }); // name（M10。省けば config.sim.autoPlayerName）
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
    // 進学先カードの regularChance は、いまの総合での規則の値と同じ（docs/api.md 6節・9節）。
    // M9：立場の確率（roleChances）と3つの倍率（企画書「レギュラーとベンチ入り」の表）
    if (r.state.phase === 'school') {
      const ov = Dopa.view.overall(r.state.player.stats);
      const GROWTH = { public: [1.1, 1.0, 0.8], elite: [1.4, 0.9, 0.3] };
      const offerStage = r.state.pending.stage;
      const offerOpts = { year: 1, mode: r.state.mode }; // M15（D-168 (3)）：カードの立場の確率は1年目・そのプレイのモードの値
      const OC = Dopa.config;
      const shift = (OC.modes[r.state.mode].luck && OC.modes[r.state.mode].luck.regularBaseShift) || 0; // 超接待だけ −5（D-171）
      const benchOff = OC.schools.benchOffsetByStage && typeof OC.schools.benchOffsetByStage[offerStage] === 'number' ? OC.schools.benchOffsetByStage[offerStage] : OC.schools.benchOffset;
      // M15（Y3、D-169）：進学先はいつも4つで、並びは 普通・急成長新設・無名・強豪（参照モードの config を使うテストは3つ）
      if (OC.schools.offerOrder) assert.equal(r.state.pending.offers.map((o) => o.school.type).join(','), 'public,rising,poor,elite', '進学先は4種類（普通・急成長新設・無名・強豪）');
      for (const o of r.state.pending.offers) {
        const type = o.school.type;
        const rcs = Dopa.engine.roleChances(ov, type, offerStage, undefined, offerOpts);
        assert.equal(JSON.stringify(o.roleChances), JSON.stringify(rcs), '進学先の roleChances（' + type + '）');
        assert.ok(Math.abs(rcs.regular + rcs.bench + rcs.out - 1) < 1e-9, 'roleChances の和は1');
        if (type === 'public' || type === 'elite') {
          assert.equal(o.regularChance, Dopa.engine.regularChance(ov, type, offerStage, undefined, offerOpts), '進学先の regularChance');
          assert.equal(o.regularChance, o.roleChances.regular, 'regularChance は roleChances.regular');
          assert.deepEqual([o.growthRegular, o.growthBench, o.growthOut], GROWTH[type], type + ' の3つの倍率（企画書の表）');
          assert.equal(o.regularBase, REGULAR_BASE[offerStage][type] + shift, type + ' の ' + offerStage + ' のレギュラーの基準（企画書の表。超接待は寄せの分を足す）');
          assert.equal(o.benchBase, o.regularBase + benchOff, 'ベンチ入りの基準は レギュラーの基準 + ベンチ入りの加減（config）');
          assert.ok(rcs.bench > 0 && rcs.out > 0 || ov > 90, 'ベンチ入り・ベンチ外にもなる');
        } else {
          assert.equal(JSON.stringify(o.roleChances), JSON.stringify({ regular: 1, bench: 0, out: 0 }), '確定の学校の roleChances');
          assert.equal(o.regularChance, 1);
          assert.equal(o.regularBase, null);
          assert.equal(o.benchBase, null);
          if (type === 'poor') assert.deepEqual([o.growthRegular, o.growthBench, o.growthOut], [null, null, null], '貧乏校は倍率が毎年抽選');
          else assert.equal(o.growthRegular, 1.3, '急成長新設の練習は1.3倍');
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


// 引き直しの確認（M14、X3、D-150。M16 の Q1 で上限なしに）。state は、抽選の結果（teammates）に来たところ。
// 乱数で選んだ回数だけ引き直し（上限が数なら 0〜上限、null〔上限なし〕なら 0〜12 回）、1回ごとに次を確かめる：events の並びと値、
// 選手ID・名前・守備位置・モードが同じ、setup.prev は変わらない、draws・rerolls・pending（rerollsMax・rerollsLeft・rerolls・canReroll）の数え方、
// 入力の state が変わらない、同じ入力なら同じ結果（JSON の写しでも）、能力が範囲内。
// 上限が数のとき、使い切ったら次の reroll は BAD_PHASE で state が変わらない。上限なしのときは canReroll が true のまま。
// 乱数で選んだ回は、戻って（create まで）同じ入力で作り直すと、同じ選手・同じ乱数・同じ回数になる（PO の変更：戻っても回数は戻らず、番号は進まない）。
// ctx.config：上限が数の config（m15Config）で動かすときに渡す（state もその config で作ったもの）。戻り値は、続けてよい state
function rerollDetour(Dopa, state, rand, ctx) {
  if (state.phase !== 'teammates') return state;
  const E = Dopa.engine;
  const C = ctx.config || Dopa.config;
  const step = (st, a) => (ctx.config ? E.step(st, a, ctx.config) : E.step(st, a));
  const max = C.player.reroll.max;
  const codeOf = (fn) => {
    try { fn(); } catch (e) { return e.code || 'NOCODE:' + e.message; }
    return null;
  };
  let n = (max === null ? [0, 0, 1, 2, 3, 3, 5, 8, 12] : [0, 0, 1, 2, 3, 3])[rand.int(0, max === null ? 8 : 5)];
  if (max !== null) n = Math.min(n, max - state.setup.rerolls);
  if (n <= 0) return state;
  ctx.detours.rerollRuns++;
  const plain = (st) => JSON.stringify(Object.assign({}, st, { setup: Object.assign({}, st.setup, { prev: null }) }));
  const leftOf = (used) => (max === null ? null : Math.max(0, max - used));
  let cur = state;
  const seen = new Set([JSON.stringify(cur.player.stats) + JSON.stringify(cur.player.abilities)]);
  for (let k = 1; k <= n; k++) {
    const before = JSON.stringify(cur);
    const used = cur.setup.rerolls; // この引き直しの前に使った回数（戻ってからの引き直しでは 0 でない）
    assert.equal(cur.pending.rerollsMax, max);
    assert.equal(cur.pending.rerollsLeft, leftOf(used), 'pending.rerollsLeft（引き直し前）');
    assert.equal(cur.pending.canReroll, true, 'pending.canReroll（引き直せるとき）');
    const input = rand.int(0, 2) === 0 ? json(cur) : cur;
    const r = step(input, { type: 'reroll' });
    assert.equal(JSON.stringify(cur), before, 'reroll が入力の state を書き換えた');
    assert.match(typesOf(r.events), new RegExp(GRAMMAR.reroll), 'reroll の events の並び: ' + typesOf(r.events));
    assert.equal(JSON.stringify(r.events[0]), JSON.stringify({ type: 'playerRerolled', reroll: used + 1, left: leftOf(used + 1), draw: cur.setup.draws + 1 }));
    assert.equal(JSON.stringify(step(json(cur), { type: 'reroll' })), JSON.stringify(r), '同じ入力なら同じ結果');
    ctx.out.events = r.events;
    if (ctx.onStep) ctx.onStep(r.state, { type: 'reroll' }, r.events);
    const nx = r.state;
    assert.equal(nx.phase, 'teammates');
    assert.equal(nx.pending.type, 'chooseTeammates');
    assert.equal(nx.pending.rerollsLeft, leftOf(used + 1));
    assert.equal(nx.pending.rerollsMax, max);
    assert.equal(nx.pending.rerolls, used + 1);
    assert.equal(nx.pending.canReroll, max === null || used + 1 < max);
    assert.equal(nx.pending.canBack, true);
    assert.equal(nx.setup.draws, cur.setup.draws + 1);
    assert.equal(nx.setup.rerolls, used + 1);
    assert.equal(JSON.stringify(nx.setup.prev), JSON.stringify(cur.setup.prev), 'setup.prev は変わらない');
    assert.equal(nx.setup.playerId, cur.setup.playerId);
    for (const key of ['id', 'name', 'position', 'kind']) assert.equal(nx.player[key], cur.player[key], '引き直しで ' + key + ' が変わった');
    assert.equal(nx.mode, cur.mode);
    assert.equal(nx.teammates.length, 0);
    assert.equal(nx.career, null);
    assertState(Dopa, nx, ctx.caps, C);
    seen.add(JSON.stringify(nx.player.stats) + JSON.stringify(nx.player.abilities));
    ctx.detours.rerolls++;
    cur = nx;
  }
  // 上限が数なら、使い切ったあとの reroll は BAD_PHASE。上限なしなら、いつまでも引ける
  if (cur.pending.canReroll === false) {
    assert.notEqual(max, null, '上限なしなのに canReroll が false');
    assert.equal(cur.pending.rerollsLeft, 0);
    const before = JSON.stringify(cur);
    assert.equal(codeOf(() => step(cur, { type: 'reroll' })), 'BAD_PHASE', '使い切ったあとの reroll は BAD_PHASE');
    assert.equal(JSON.stringify(cur), before, 'BAD_PHASE で state が変わった');
    ctx.detours.rerollLimit++;
  }
  // 戻って同じ入力で作り直す（create の入力は doneWith.create。back を使わない通しでは、同じ名前・守備位置を自分で作る）
  if (ctx.back && rand.int(0, 2) === 0) {
    const input = ctx.doneWith.create || { type: 'createPlayer', name: cur.player.name, position: cur.player.position };
    const b = step(cur, { type: 'back' });
    assert.equal(b.state.phase, 'create');
    assert.equal(b.state.setup.draws, cur.setup.draws, '戻っても番号は進まない・戻らない');
    assert.equal(b.state.setup.rerolls, cur.setup.rerolls, '戻っても回数は戻らない');
    assert.equal(b.state.player, null);
    if (ctx.onStep) ctx.onStep(b.state, { type: 'back' }, b.events);
    const again = step(b.state, input);
    if (ctx.onStep) ctx.onStep(again.state, input, again.events);
    assert.equal(again.state.phase, 'teammates');
    assert.equal(again.state.pending.rerollsLeft, cur.pending.rerollsLeft, '戻って作り直しても残りの回数は同じ（上限が数なら最初の数に戻らない）');
    assert.equal(again.state.pending.rerolls, cur.pending.rerolls, '戻って作り直しても使った回数は同じ');
    assert.equal(again.state.pending.canReroll, cur.pending.canReroll);
    assert.equal(JSON.stringify(again.state.player), JSON.stringify(cur.player), '戻って同じ入力なら同じ選手');
    assert.equal(JSON.stringify(again.state.rng), JSON.stringify(cur.rng), '戻って同じ入力なら同じ乱数');
    assert.equal(plain(again.state), plain(cur), '戻って同じ入力なら、戻る先（setup.prev）を除いて同じ state');
    assertState(Dopa, again.state, ctx.caps, C);
    ctx.out.events = again.events;
    ctx.detours.rerollBack++;
    cur = again.state;
  }
  return cur;
}

// 企画書「レギュラーとベンチ入り」の基準の総合の表（普通・強豪）。小学（少年野球チーム）は 15
const REGULAR_BASE = {
  junior: { public: 25, elite: 40 }, high: { public: 35, elite: 50 }, university: { public: 47, elite: 62 },
  workHigh: { public: 37, elite: 52 }, workUniv: { public: 55, elite: 70 },
};
// 企画書の練習の倍率（レギュラー・ベンチ入り・ベンチ外）。急成長新設は 1.3（確定）、貧乏は毎年の当たり年（5段階。倍率は config.schools.poorLuck）
const PRACTICE = { kids: [1.0, 1.0, 0.6], public: [1.1, 1.0, 0.8], elite: [1.4, 0.9, 0.3] };
// M15（Y4、D-167 (2)）：5段階の id（この順）。倍率は config から読む（T-1503 の調整で動く）。前の版の3段階の id は bust（0.5）まで同じ id で引ける
const POOR_LUCK_IDS = ['jackpot', 'good', 'normal', 'bust', 'bigBust'];
function poorLuckMult(Dopa, id) {
  const row = Dopa.config.schools.poorLuck.find((x) => x.id === id);
  assert.ok(row, '部費ガチャの段階 ' + id);
  return row.growthMult;
}

// 企画書（M9）の表：ドラフトのある学年と戦力外の基準（企画書「年表」「戦力外（社会人）」から書き写した。config は読まない。
// 基準はモードの補正の前。モードの補正は config.draft.release.modeShift〔PO の決定。企画書にはまだない〕）
const DRAFT_YEARS = { elementary: [], junior: [], high: [3], university: [4], workHigh: [3, 4, 5], workUniv: [2] };
const STAGE_SPINS = { elementary: 6, junior: 3, high: 3, university: 4, workHigh: 5, workUniv: 2 };
const RELEASE_BASE = { workHigh: [44, 48, 52, 56], workUniv: [60] };
const STAGE_OF_KIND = { high: 'high', university: 'university', workHigh: 'workHigh', workUniv: 'workUniv' };
// ドラフトの年齢（企画書の指名ラインの表：高校18歳、大学22歳、高卒社会人 21・22・23歳、大卒社会人 24歳）
const DRAFT_AGE = { high: { 3: 18 }, university: { 4: 22 }, workHigh: { 3: 21, 4: 22, 5: 23 }, workUniv: { 2: 24 } };

// 大会の実績のスカウト点を、年の記録（years）から別に計算する（docs/api.md 4節）：出た大会ごとの
// 「段のスカウト点 × 下剋上（貧乏校だけ2倍）× 立場（ベンチ入りは0.5）」の最大。一度も出ていなければ −3
function expectedTournamentScout(Dopa, rec) {
  const C = Dopa.config;
  let max = null;
  for (const y of rec.years) {
    if (y.tier === null || y.tier === undefined) continue;
    const v = C.tournament.tiers[y.tier].scout * (rec.school.type === 'poor' ? 2 : 1) * (y.role === 'bench' ? 0.5 : 1);
    if (max === null || v > max) max = v;
  }
  return max === null ? -3 : max;
}

// ReleaseCheck（api.md 4節）の形と値：基準は企画書の表（モードの補正を足す）、released は overall < threshold
function assertReleaseCheck(Dopa, rc, mode, overall, label) {
  const C = Dopa.config;
  assert.ok(rc.stage === 'workHigh' || rc.stage === 'workUniv', label + ' 社会人だけが戦力外になる: ' + rc.stage);
  const base = RELEASE_BASE[rc.stage][rc.year - 1];
  assert.equal(typeof base, 'number', label + ' 基準のない学年で判定した: ' + rc.stage + ' ' + rc.year);
  const shift = C.draft.release.modeShift ? C.draft.release.modeShift[mode] || 0 : 0;
  assert.ok(Math.abs(rc.threshold - (base + shift)) < 1e-9, label + ' 基準 ' + rc.threshold + '（企画書 ' + base + '、モードの補正 ' + shift + '）');
  assert.equal(rc.threshold, Dopa.engine.releaseThreshold(rc.stage, rc.year, mode), label + ' releaseThreshold と同じ');
  assert.equal(Dopa.engine.releaseThreshold(rc.stage, rc.year), base, label + ' モードを省くと企画書の値');
  assert.ok(Math.abs(rc.overall - overall) < 1e-9, label + ' 判定に使う総合（小数のまま）');
  assert.equal(rc.released, rc.overall < rc.threshold, label + ' 「未満」で戦力外（ちょうどは残る）');
  // その年の年齢：その段階のドラフトの最初の年を基準に1歳ずつ（高卒社会人の1年目は19歳、大卒社会人の1年目は23歳）
  const age0 = rc.stage === 'workHigh' ? 19 : 23;
  assert.equal(rc.age, age0 + rc.year - 1, label + ' 年齢');
}

// draftChoice の pending（docs/api.md 6節）：選択肢、進む先、総合、入団時の伸びの量
function assertChoicePending(Dopa, s) {
  const C = Dopa.config;
  const p = s.pending;
  const rec = s.career.stages[s.career.stages.length - 1];
  assert.ok(rec.draft, 'draftChoice のときは、いまの段階にドラフトの結果がある');
  assert.ok(p.kind === 'high' || p.kind === 'university' || p.kind === 'workHigh', '社会人のドラフトで選択の局面になるのは高卒社会人の3・4年目の指名漏れだけ: ' + p.kind);
  assert.equal(p.kind, rec.draft.kind);
  assert.equal(p.drafted, rec.draft.drafted);
  assert.equal(p.rank, rec.draft.rank);
  assert.equal(rec.draft.decision, null, '選ぶまで decision は null');
  assert.equal(JSON.stringify(p.options), JSON.stringify(p.drafted ? ['join', 'refuse'] : ['retire', 'continue']), 'options の並び');
  const ov = Dopa.view.overall(s.player.stats);
  assert.ok(Math.abs(p.overall - ov) < 1e-9);
  if (p.kind === 'workHigh') {
    // M9：高卒社会人の3・4年目の指名漏れで、戦力外に残ったとき。段階は変わらず、次の年へ続けるか、やめるか
    assert.equal(p.drafted, false, '高卒社会人で選択になるのは指名漏れだけ（指名なら自動で入団）');
    assert.deepEqual(DRAFT_YEARS.workHigh.slice(0, 2), [3, 4]);
    assert.ok(rec.draft.year === 3 || rec.draft.year === 4, '最後のドラフト（5年目）の指名漏れは選択なしで引退');
    assert.equal(rec.draft.year, s.career.year, 'ドラフトの学年は、いまの学年');
    assert.equal(p.nextRoute, null, '段階は変わらない');
    assert.equal(p.nextYear, s.career.year + 1);
    assert.equal(p.threshold, null);
    assert.ok(p.release && p.release.released === false, '選択に残ったのは戦力外でないとき');
    assertReleaseCheck(Dopa, p.release, s.mode, ov, 'pending.release');
    assert.equal(p.release.year, s.career.year);
    assert.equal(JSON.stringify(rec.years[rec.years.length - 1].release), JSON.stringify(p.release), 'YearRecord.release と pending.release');
  } else {
    assert.equal(p.nextYear, null, '段階が変わるときの nextYear は null');
    assert.equal(p.release, null, '高校・大学の選択に release はない');
    if (p.kind === 'high') {
      assert.equal(p.threshold, C.draft.universityThreshold);
      assert.equal(p.nextRoute, ov >= C.draft.universityThreshold ? 'university' : 'workHigh');
    } else {
      assert.equal(p.threshold, null);
      assert.equal(p.nextRoute, 'workUniv');
    }
  }
  assert.equal(p.joinBonus, p.drafted ? JOIN_BONUS[p.rank - 1] : null);
  // 入団時の伸びの目安（D-059）：モード補正後の値。画面の「全能力 +N（目安）」はこれを出す
  if (p.drafted) assert.ok(Math.abs(p.joinGrowth - p.joinBonus * C.modes[s.mode].growthMult) < 1e-9, 'pending.joinGrowth ＝ joinBonus × モードの成長の補正（' + s.mode + '）: ' + p.joinGrowth);
  else assert.equal(p.joinGrowth, null, '指名漏れの joinGrowth は null');
}

// M16（T-1602）：M16 で変える値を M15 の値に戻した config（docs/api.md 20節の冒頭。引き直しは3回まで、成長ボーナスの合計は +15%、
// SS は +5%、ゾーンの保証なし、特殊能力は5つまで、T-1603 で動かした指名ラインと接待・超接待の成長の補正、部費ガチャの表）。上限の決まりを数のままで確かめるテストが使う（上限なしの既定の config とは別に確かめる）
function m15Config(Dopa) {
  return Dopa.createConfig({
    player: { reroll: { max: 3 } },
    teammates: { bonusCap: 0.15, bonusByRank: { SS: 0.05 } },
    zone: { guaranteeTripleOrBetter: false },
    abilities: { maxCount: 5 },
    // M16 の調整（T-1603）で動かした値も M15 の値に戻す（指名ラインと成長の補正。前の版と同じ events・state になる）
    draft: { lines: { workHigh: 78, university: 84, workUniv: 90 }, linesByAge: { workHigh: { 22: 85, 23: 89 } } },
    modes: { easy: { growthMult: 0.85 }, veryEasy: { growthMult: 0.65 } },
    // 部費ガチャの表（T-1603 の再調整〔D-192〕で動かした確率と倍率も M15 の値に戻す。id・label・zone は config の今の並びのまま）
    schools: {
      poorLuck: [
        { id: 'jackpot', label: '大当たり年', prob: 0.10, growthMult: 2.0, zone: true },
        { id: 'good', label: '当たり年', prob: 0.20, growthMult: 1.25, zone: false },
        { id: 'normal', label: 'ふつうの年', prob: 0.35, growthMult: 1.0, zone: false },
        { id: 'bust', label: 'ハズレ年', prob: 0.30, growthMult: 0.45, zone: false },
        { id: 'bigBust', label: '大ハズレ年', prob: 0.05, growthMult: 0.2, zone: false },
      ],
    },
  });
}

// チームメイト3人の成長ボーナスの合計の上限（企画書の決まりを config の定義から別に数える）。bonusCap が数ならその数、
// null（M16 の上限なし）なら「いちばん高いランクのボーナス ＋ 頼れる先輩 ＝ 1人あたりの最大」×「いちばん高い相性の倍率」×「最大人数」（SS 3人で 0.36）。
// 小数のゆれは 1e-6 で丸める
function teammateBonusCeiling(C) {
  if (C.teammates.bonusCap !== null) return C.teammates.bonusCap;
  const base = Math.max(...Object.values(C.teammates.bonusByRank)) + C.abilities.rare.reliableSenior.teammateBonusAdd;
  const mult = Math.max(...Object.values(C.teammates.positionMatch).map((m) => m.mult));
  return Math.round(base * mult * C.teammates.maxCount * 1e6) / 1e6;
}

// 特殊能力の配列の長さの上限（企画書の決まりを config の定義から別に数える）：数ならその数、null なら識別子の種類の数（才・レア・マイナス）
function abilityLengthLimit(C) {
  const max = C.abilities.maxCount;
  if (max !== null) return max;
  return Object.keys(C.abilities.talent.names).length + Object.keys(C.abilities.rare).length + Object.keys(C.abilities.minus).length;
}

// 状態の性質（各局面で成り立つこと）
// M16（T-1602）：cfg は state を作った config（省けば Dopa.config）。引き直しの上限と特殊能力の上限は null（上限なし）になりうるので、
//   cfg の値が null か数かで確かめ方を分ける（null を数として比べない。D-188 (1)）
function assertState(Dopa, s, caps, cfg) {
  const C = Dopa.config;
  const RC = cfg || C;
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
    // M9：終わり方の理由。入団は joined、引退は quit・lastDraft・released のどれか。戦力外のときだけ release（ReleaseCheck）が入る
    if (s.ending.type === 'joined') assert.equal(s.ending.reason, 'joined');
    else assert.ok(['quit', 'lastDraft', 'released'].includes(s.ending.reason), 'ending.reason: ' + s.ending.reason);
    if (s.ending.reason === 'released') {
      assert.ok(s.ending.release && s.ending.release.released === true, '戦力外の ending.release');
      assertReleaseCheck(Dopa, s.ending.release, s.mode, Dopa.view.overall(s.player.stats), 'ending.release');
    } else assert.equal(s.ending.release, null, '戦力外でない ending.release は null');
    assert.equal(Dopa.view.endingLabel(s.ending), C.draft.endingLabels[s.ending.reason], 'view.endingLabel');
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
  // 引き直し（M14、X3。M16 の Q1 で上限なしに）：setup.draws・setup.rerolls は0以上の整数で、reroll で両方が増えるので rerolls ≦ draws。
  // 抽選の結果の pending は、上限が数なら rerollsLeft ＝ max(0, 上限 − setup.rerolls)、null（上限なし）なら rerollsLeft は null。
  // rerolls ＝ setup.rerolls、canReroll ＝ （上限なし または 残りが1以上）（docs/api.md 20.1）
  assert.ok(Number.isInteger(s.setup.draws) && s.setup.draws >= 0 && Number.isInteger(s.setup.rerolls) && s.setup.rerolls >= 0, 'setup.draws・rerolls');
  const rmax = RC.player.reroll.max;
  assert.ok(rmax === null || (Number.isInteger(rmax) && rmax >= 0), 'config.player.reroll.max は null か0以上の整数');
  assert.ok(s.setup.rerolls <= s.setup.draws, 'setup.rerolls は draws 以下');
  if (rmax !== null) assert.ok(s.setup.rerolls <= rmax, 'setup.rerolls は上限以下');
  if (s.phase === 'teammates') {
    const left = rmax === null ? null : Math.max(0, rmax - s.setup.rerolls);
    assert.equal(s.pending.rerollsMax, rmax, 'pending.rerollsMax');
    assert.equal(s.pending.rerollsLeft, left, 'pending.rerollsLeft');
    assert.equal(s.pending.rerolls, s.setup.rerolls, 'pending.rerolls');
    assert.equal(s.pending.canReroll, rmax === null || left > 0, 'pending.canReroll');
  } else if (s.pending) {
    for (const k of ['rerollsLeft', 'rerollsMax', 'rerolls', 'canReroll']) assert.ok(!(k in s.pending), s.phase + ' の pending に ' + k + ' がある');
  }
  if (s.player) {
    const stats = C.player.stats[s.player.kind];
    assert.equal(JSON.stringify(Object.keys(s.player.stats)), JSON.stringify(stats));
    // M14（X5）：能力の範囲は能力ごと。突破していない能力は 0〜モードの上限、突破した能力は 100〜120。
    // 突破は通常モードだけ。突破した能力は、突破の時点で壁（100）に届いているので、100未満には戻らない
    const br = s.player.breakthroughs;
    assert.ok(Array.isArray(br), 'player.breakthroughs は配列');
    assert.equal(new Set(br).size, br.length, 'breakthroughs に重複');
    assert.ok(br.every((k) => stats.includes(k)), 'breakthroughs は能力の識別子: ' + br);
    if (!BREAKTHROUGH.modes.includes(s.mode)) assert.equal(br.length, 0, s.mode + ' で突破した能力がある');
    for (const k of stats) {
      const v = s.player.stats[k];
      const broken = br.includes(k);
      const cap = broken ? BREAKTHROUGH.cap : caps[s.mode];
      assert.ok(Number.isFinite(v) && v >= 0 && v <= cap, k + ' が範囲外: ' + v + '（上限 ' + cap + (broken ? '・突破済み' : '') + '）');
      if (broken) assert.ok(v >= MODE_CAPS[s.mode], '突破した能力 ' + k + ' が壁 ' + MODE_CAPS[s.mode] + ' を下回った: ' + v);
      assert.equal(Dopa.engine.statCapOf(s.player, k, s.mode), cap, 'statCapOf（' + k + '）');
    }
    const ab = s.player.abilities;
    // M16（Q4）：上限が数ならその数以下、null（上限なし）なら config にある識別子の数（才・レア・マイナス）以下（同じものは持てない）
    assert.ok(ab.length <= abilityLengthLimit(RC), '特殊能力が多すぎる: ' + ab.length);
    assert.equal(new Set(ab.map((a) => a.id)).size, ab.length, '特殊能力が重複');
  }
  if (s.career) {
    const c = s.career;
    const spins = C.timeline.stages[c.stage].spins;
    assert.equal(spins, STAGE_SPINS[c.stage], '段階の年数（企画書の年表）: ' + c.stage);
    assert.ok(c.year >= 1 && c.year <= spins);
    assert.ok(c.zoneYears >= 0 && c.zoneYears <= 3);
    assert.ok(c.spin >= 1 && c.spin <= C.timeline.maxSpins);
    assert.equal(c.stages[c.stages.length - 1].stage, c.stage);
    // 通算のスピン数 = 前の段階の年数の和 + いまの年。終わった段階（最後以外）は全部の年を終えている
    let sum = 0;
    for (const st of c.stages.slice(0, -1)) {
      sum += C.timeline.stages[st.stage].spins;
      assert.equal(st.years.length, C.timeline.stages[st.stage].spins, st.stage + ' は最後まで終えている');
    }
    assert.equal(c.spin, sum + c.year, '通算スピン');
    assert.ok(c.spin <= C.timeline.maxSpins);
    const rec = c.stages[c.stages.length - 1];
    assert.equal(rec.years.length, c.year);
    // M9：立場（D-074）。regular は role === 'regular' と同じ値。毎年の記録に role が入る。確定の学校は常にレギュラー
    assert.ok(['regular', 'bench', 'out'].includes(c.role), 'career.role: ' + c.role);
    assert.equal(c.regular, c.role === 'regular', 'career.regular は role === regular');
    for (const y of rec.years) {
      assert.ok(['regular', 'bench', 'out'].includes(y.role), 'YearRecord.role: ' + y.role);
      assert.equal(y.regular, y.role === 'regular');
      if (y.tier !== null) assert.ok(y.role === 'regular' || y.role === 'bench', 'ベンチ外の年に大会の記録がある');
      if (y.release !== null) {
        assert.equal(y.release.stage, c.stage);
        assert.equal(y.release.year, y.year);
        const lastOfReleased = s.phase === 'result' && s.ending.reason === 'released' && y === rec.years[rec.years.length - 1];
        assert.equal(y.release.released, lastOfReleased, '戦力外の判定は、戦力外で終わった最後の年だけ true');
      }
    }
    assert.equal(rec.years[rec.years.length - 1].role, c.role, '今年の YearRecord.role は career.role');
    // M14（X5）：YearRecord.breakthrough は null か空でない能力の配列。突破した年は、通常モード・レギュラー・段が境目以上の大会の年。
    // 全段階の年の記録の breakthrough をつなぐと、player.breakthroughs（起きた順）になる
    const flat = [];
    for (const st of c.stages) {
      for (const y of st.years) {
        assert.ok('breakthrough' in y, 'YearRecord に breakthrough のキーがない');
        if (y.breakthrough === null) continue;
        assert.ok(Array.isArray(y.breakthrough) && y.breakthrough.length > 0, 'YearRecord.breakthrough は空でない配列か null');
        assert.ok(BREAKTHROUGH.modes.includes(s.mode) && y.role === BREAKTHROUGH.role && y.tier !== null && y.tier >= BREAKTHROUGH.minTierRange[0], '突破の条件を満たさない年の記録に breakthrough: ' + JSON.stringify(y.breakthrough));
        flat.push(...y.breakthrough);
      }
    }
    assert.equal(JSON.stringify(flat), JSON.stringify(s.player.breakthroughs), 'YearRecord.breakthrough をつなぐと player.breakthroughs');
    if (c.school.type === 'rising' || c.school.type === 'poor') assert.ok(rec.years.every((y) => y.role === 'regular'), '確定の学校は常にレギュラー');
    // 一度レギュラーを取ったら、その段階の終わりまでレギュラー
    let got = false;
    for (const y of rec.years) {
      if (got) assert.equal(y.role, 'regular', 'レギュラーは外れない');
      if (y.role === 'regular') got = true;
    }
    if (rec.regularYear !== null) assert.equal(rec.years[rec.regularYear - 1].role, 'regular', 'regularYear の年の立場');
    // StageRecord.drafts は draft の古い順。最後が draft と同じ
    assert.ok(Array.isArray(rec.drafts));
    assert.ok(rec.drafts.length <= DRAFT_YEARS[c.stage].length);
    assert.equal(JSON.stringify(rec.drafts.length ? rec.drafts[rec.drafts.length - 1] : null), JSON.stringify(rec.draft), 'draft は drafts の最後');
    if (c.school.type === 'poor') assert.ok(POOR_LUCK_IDS.includes(c.luck), '部費ガチャの段階: ' + c.luck);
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

// 能力突破の確認（M14、X5、D-151 (4)。docs/api.md 18.3）。tournament イベント e のステップで、突破が決まりどおりに起きている（または
// 起きていない）ことを、企画書の値（BREAKTHROUGH）から別に計算して照らす：
//   条件 ＝ 通常モード かつ レギュラー かつ 段 ≧ 境目（config の minTier。3〜4であること）。
//   条件がそろえば、大会の伸びのあとで壁（モードの上限、100）に届いたまだ突破していない能力を、能力の並び順にすべて突破させる。
//   そろわなければ、突破しない（breakthrough イベントも、breakthroughs の増加もない）
//   乱数は引かない：突破を切った config（breakthrough.modes: []）で同じ入力を step した結果と、乱数・イベント（breakthrough を除く）が同じ
function assertBreakthrough(Dopa, before, action, after, events, e) {
  const C = Dopa.config;
  const stats = C.player.stats[before.player.kind];
  const minTier = C.breakthrough.minTier[e.stage];
  assert.ok(Number.isInteger(minTier) && minTier >= BREAKTHROUGH.minTierRange[0] && minTier <= BREAKTHROUGH.minTierRange[1], 'minTier[' + e.stage + '] が企画書の範囲（全国ベスト4以上＝段3〜4）にない: ' + minTier);
  assert.equal(C.breakthrough.cap, BREAKTHROUGH.cap);
  assert.equal(JSON.stringify(C.breakthrough.modes), JSON.stringify(BREAKTHROUGH.modes));
  assert.equal(C.breakthrough.role, BREAKTHROUGH.role);
  const cond = BREAKTHROUGH.modes.includes(before.mode) && e.role === BREAKTHROUGH.role && e.tier >= minTier;
  const wall = MODE_CAPS[before.mode];
  const had = before.player.breakthroughs;
  const want = cond ? stats.filter((k) => after.player.stats[k] >= wall && !had.includes(k)) : [];
  const got = events.filter((x) => x.type === 'breakthrough');
  assert.equal(action.type, 'playTournament');
  if (want.length === 0) {
    assert.equal(got.length, 0, '突破の条件を満たさないのに breakthrough イベント（' + before.mode + '・' + e.role + '・段' + e.tier + '）: ' + JSON.stringify(got));
    assert.equal(JSON.stringify(after.player.breakthroughs), JSON.stringify(had), '突破していないのに breakthroughs が変わった');
  } else {
    assert.equal(got.length, 1, 'breakthrough イベントは1年に1つ');
    const b = got[0];
    assert.equal(JSON.stringify(b.stats), JSON.stringify(want), '突破した能力（能力の並び順、壁に届いたすべて）');
    assert.equal(b.stage, e.stage);
    assert.equal(b.year, e.year);
    assert.equal(b.tier, e.tier);
    assert.equal(b.cap, BREAKTHROUGH.cap);
    assert.equal(b.wall, wall);
    assert.equal(JSON.stringify(after.player.breakthroughs), JSON.stringify(had.concat(want)), 'breakthroughs に起きた順で足す');
    // tournament のすぐあと
    const types = events.map((x) => x.type);
    assert.equal(types[types.indexOf('tournament') + 1], 'breakthrough', 'breakthrough は tournament のすぐあと');
    // YearRecord.breakthrough
    const rec = after.career.stages[after.career.stages.length - 1];
    assert.equal(JSON.stringify(rec.years[e.year - 1].breakthrough), JSON.stringify(want), 'YearRecord.breakthrough');
    // 突破した能力は、突破したときは壁ちょうど（その年の伸びでは120まで伸びない）
    for (const k of want) assert.equal(after.player.stats[k], wall, k + ' は突破の年は壁ちょうど');
  }
  // 大会の伸びのあと、突破していない能力が壁を超えない・突破していた能力が120を超えない
  for (const k of stats) assert.ok(after.player.stats[k] <= capOfStat(after.player, k, before.mode) + 1e-9, k + ' が上限を超えた');
  // 乱数を引かない：突破を切った config と、乱数・能力・イベント（breakthrough を除く）が同じ
  {
    const off = Dopa.createConfig({ breakthrough: { modes: [] } });
    const r0 = Dopa.engine.step(JSON.parse(JSON.stringify(before)), action, off);
    assert.equal(JSON.stringify(r0.state.rng), JSON.stringify(after.rng), '突破は乱数を引かない（突破あり・なしで乱数の状態が同じ）');
    assert.equal(JSON.stringify(r0.state.player.stats), JSON.stringify(after.player.stats), '突破の有無で能力の値が変わった');
    assert.equal(JSON.stringify(r0.events.filter((x) => x.type !== 'breakthrough')), JSON.stringify(events.filter((x) => x.type !== 'breakthrough')), 'breakthrough 以外のイベントが同じ');
    assert.equal(r0.state.player.breakthroughs.length, had.length, '突破を切った config では突破しない');
  }
}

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
      // M9：練習の倍率は立場と学校で決まる（企画書の表）。貧乏校はその年の当たり年、急成長新設は1.3
      const cb = before.career;
      let want;
      if (cb.school.type === 'poor') want = poorLuckMult(Dopa, cb.luck);
      else if (cb.school.type === 'rising') want = 1.3;
      else want = PRACTICE[cb.school.type][['regular', 'bench', 'out'].indexOf(cb.role)];
      assert.equal(e.multParts.school, want, '練習の倍率（' + cb.school.type + '・' + cb.role + (cb.luck ? '・' + cb.luck : '') + '）');
    }
    if (e.type === 'poorLuck') {
      // M15（Y4・Y5、D-167 (3)・D-170・D-171）：5段階。probs はその年の抽選に使った確率（config.schools.poorLuck の並び。超接待は置き換え後）
      const PL = Dopa.config.schools.poorLuck;
      const lk = Dopa.config.modes[after.mode].luck;
      const want = lk && lk.poorLuckProbs ? lk.poorLuckProbs : PL.map((x) => x.prob);
      assert.equal(PL.map((x) => x.id).join(','), POOR_LUCK_IDS.join(','), '5段階の id の並び');
      assert.equal(JSON.stringify(e.probs), JSON.stringify(want), 'poorLuck.probs（' + after.mode + '）');
      assert.ok(Math.abs(e.probs.reduce((x, y) => x + y, 0) - 1) < 1e-9, 'poorLuck.probs の和は1');
      assert.ok(POOR_LUCK_IDS.includes(e.luck), '段階の id: ' + e.luck);
      assert.equal(e.growthMult, poorLuckMult(Dopa, e.luck));
      if (e.zone) assert.equal(e.luck, 'jackpot', 'ゾーンに入るのは大当たりだけ（すでにゾーン中の大当たりは zone: false）');
    }
    if (e.type === 'tournamentSkipped') {
      // M15（Y2、D-168 (1)）：小1〜小5のレギュラーでない年は「大会がない」扱いで、tournamentSkipped を出さない。小6のベンチ外は notRegular
      const cb = before.career;
      assert.ok(!(cb.stage === 'elementary' && cb.year < 6), '小1〜小5で tournamentSkipped は出ない: 小' + cb.year);
      assert.ok(Dopa.config.timeline.stages[cb.stage].tournamentYears.includes(cb.year), '大会のない学年に tournamentSkipped');
      if (e.reason === 'notRegular') assert.equal(cb.role, 'out', 'notRegular はベンチ外');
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
      // M9（D-074）：レギュラーとベンチ入りが出られる。ベンチ入りは控えとして出て、伸びとスカウト点（大会の実績）が半分
      assert.ok(e.role === 'regular' || e.role === 'bench', '大会に出るのはレギュラーかベンチ入りだけ: ' + e.role);
      if (e.stage === 'elementary' && e.year < 6) assert.equal(e.role, 'regular', 'M15：小1〜小5の大会に出るのはレギュラーだけ（小' + e.year + '）');
      assert.equal(e.role, before.career.role, 'tournament.role は今年の立場');
      assert.equal(before.pending.role, e.role, 'pending.role');
      assert.equal(e.roleMult, e.role === 'bench' ? 0.5 : 1, 'tournament.roleMult');
      const poor = before.career.school.type === 'poor';
      assert.ok(Math.abs(e.scout - C.tournament.tiers[e.tier].scout * (poor ? 2 : 1) * e.roleMult) < 1e-9, 'tournament.scout（段のスカウト点 × 下剋上 × 立場）: ' + e.scout);
      if (e.upset) assert.ok(poor, '下剋上は貧乏校だけ');
      assert.ok(Math.abs(e.growth - C.tournament.tiers[e.tier].growth * (e.upset ? 2 : 1) * C.modes[before.mode].growthMult * e.roleMult) < 1e-9, 'tournament.growth（段の伸び × 下剋上 × モード × 立場）: ' + e.growth);
      assertBreakthrough(Dopa, before, action, after, events, e);
    }
    if (e.type === 'regularCheck') {
      // M9（D-074・D-078）：立場の判定。年の始めの総合（このステップで能力は動かない）で確率が決まる
      const c = after.career;
      const ov = Dopa.view.overall(after.player.stats);
      assert.equal(e.role, c.role, 'regularCheck.role は今年の立場');
      assert.ok(['regular', 'bench', 'out'].includes(e.role));
      if (e.guaranteed) {
        assert.ok(c.school.type === 'rising' || c.school.type === 'poor', '確定は新設と貧乏だけ');
        assert.equal(e.chance, 1);
        assert.equal(e.success, true);
        assert.equal(e.role, 'regular');
        assert.equal(e.benchChance, null);
        assert.equal(e.benchSuccess, null);
        assert.equal(c.year, 1, '確定の通知は1年目だけ');
      } else {
        // M15（Y2・Y5、D-168 (3)）：その年（学年）・そのプレイのモードの値
        const yo = { year: c.year, mode: after.mode };
        const rc = Dopa.engine.roleChances(ov, c.school.type, c.stage, undefined, yo);
        assert.ok(Math.abs(e.chance - Dopa.engine.regularChance(ov, c.school.type, c.stage, undefined, yo)) < 1e-12, 'regularCheck.chance');
        assert.ok(Math.abs(rc.regular - e.chance) < 1e-12);
        assert.ok(Math.abs(rc.regular + rc.bench + rc.out - 1) < 1e-9, 'roleChances の和は1');
        if (e.success) {
          assert.equal(e.role, 'regular');
          assert.equal(e.benchChance, null, 'レギュラーを取ったらベンチ入りの判定はしない');
          assert.equal(e.benchSuccess, null);
        } else {
          assert.equal(typeof e.benchSuccess, 'boolean', 'レギュラーに外れたらベンチ入りを判定する');
          assert.equal(e.role, e.benchSuccess ? 'bench' : 'out');
          assert.ok(Math.abs(rc.bench - (1 - e.chance) * e.benchChance) < 1e-12, 'roleChances.bench = (1 − レギュラー) × ベンチ入りの確率');
          assert.ok(e.benchChance >= 0 && e.benchChance <= 1);
          // ベンチ入りの基準は「レギュラーの基準 + ベンチ入りの加減（既定 −8、小学は config の benchOffsetByStage）」：
          // 総合 −加減 でのレギュラーの確率と同じ（幅も同じ。M15）
          const bo = Dopa.config.schools.benchOffsetByStage && typeof Dopa.config.schools.benchOffsetByStage[c.stage] === 'number' ? Dopa.config.schools.benchOffsetByStage[c.stage] : Dopa.config.schools.benchOffset;
          assert.ok(Math.abs(e.benchChance - Dopa.engine.regularChance(ov - bo, c.school.type, c.stage, undefined, yo)) < 1e-9, 'benchChance は基準 + ベンチ入りの加減の同じ形の確率');
        }
      }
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
      // M9：年と年齢（企画書の表：高卒社会人は3・4・5年目の 21・22・23歳）。pending と同じ値
      const pend = before.pending;
      assert.equal(pend.type, 'draft');
      assert.ok(DRAFT_YEARS[STAGE_OF_KIND[e.kind]].includes(e.year), e.kind + ' のドラフトの学年: ' + e.year);
      assert.equal(e.year, pend.year, 'draft.year と pending.year');
      assert.equal(e.year, before.career.year, 'ドラフトの学年はいまの学年');
      assert.equal(e.age, DRAFT_AGE[e.kind][e.year], e.kind + ' ' + e.year + '年目のドラフトの年齢');
      assert.equal(e.age, pend.age, 'draft.age と pending.age');
      assert.equal(pend.final, e.year === DRAFT_YEARS[STAGE_OF_KIND[e.kind]][DRAFT_YEARS[STAGE_OF_KIND[e.kind]].length - 1], 'pending.final はその段階の最後のドラフトか');
      // 指名ライン：年齢ごとの表（あれば）か種類の表 + モードの補正。確率は draftChance（age つき）と同じ
      const byAge = C.draft.linesByAge && C.draft.linesByAge[e.kind];
      const baseLine = byAge && typeof byAge[e.age] === 'number' ? byAge[e.age] : C.draft.lines[e.kind];
      assert.ok(Math.abs(e.line - (baseLine + C.modes[before.mode].draftLineShift)) < 1e-9, e.kind + ' ' + e.age + '歳のライン ' + e.line);
      assert.equal(Dopa.engine.draftChance(e.scout.total, e.kind, before.mode, e.age), e.chance, 'draftChance(…, age) と draft.chance');
      // 大会の実績：出た大会ごとのスカウト点（ベンチ入りは半分）の最大。一度も出ていなければ −3
      assert.ok(Math.abs(e.scout.tournament - expectedTournamentScout(Dopa, before.career.stages[before.career.stages.length - 1])) < 1e-9, 'draft.scout.tournament（大会ごとの最大）');
      if (e.drafted) {
        assert.ok(Number.isInteger(e.rank) && e.rank >= 1 && e.rank <= 6, '指名順位は1〜6（育成はない）: ' + e.rank);
        assert.equal(e.rank, expectedRank(e.scout.total - e.line), '指名順位が「スカウト評価 − ライン」の表と違う（D-055）');
      } else assert.equal(e.rank, null);
      // 段階の記録：drafts の末尾に足され、draft は最後のもの
      const rec = after.career.stages[after.career.stages.length - 1];
      assert.equal(rec.drafts.length, before.career.stages[before.career.stages.length - 1].drafts.length + 1, 'drafts に1つ足される');
      assert.equal(rec.drafts[rec.drafts.length - 1].year, e.year);
      assert.equal(rec.drafts.length, DRAFT_YEARS[STAGE_OF_KIND[e.kind]].indexOf(e.year) + 1, '何回目のドラフトか');
    }
    if (e.type === 'releaseCheck') {
      // 戦力外の判定（M9、D-076）：社会人の、まだゲームが続く年の終わり。乱数は使わない（下の rng の確認は playthrough.test.js）
      assertReleaseCheck(Dopa, e, before.mode, Dopa.view.overall(after.player.stats), 'releaseCheck');
      assert.equal(e.stage, before.career.stage);
      assert.equal(e.year, before.career.year);
      const final = e.year === C.timeline.stages[e.stage].spins;
      assert.ok(!final, '最後の年は戦力外の判定をしない（ドラフトだけ）');
      const isDraftYear = DRAFT_YEARS[e.stage].includes(e.year);
      // ドラフトのある年はドラフトのあと（指名漏れのときだけ）。ない年は spin・大会のあと
      if (isDraftYear) {
        assert.equal(action.type, 'draft');
        assert.equal(events.find((x) => x.type === 'draft').drafted, false, '指名されたら戦力外の判定はしない');
      } else assert.ok(action.type === 'spin' || action.type === 'playTournament');
      // YearRecord に同じ中身が入る（type を除く）
      const rec = after.career.stages[after.career.stages.length - 1];
      const copy = Object.assign({}, e);
      delete copy.type;
      assert.equal(JSON.stringify(rec.years[e.year - 1].release), JSON.stringify(copy), 'YearRecord.release と releaseCheck');
      // 戦力外なら続けて stageEnded → gameEnded（reason: released）、残れば続きがある
      const released = events.some((x) => x.type === 'gameEnded');
      assert.equal(released, e.released, '戦力外のときだけ終わる');
    }
    if (e.type === 'stageEnded') {
      // 大会の実績（tournamentScout）は、出た大会ごとの最大（ベンチ入りは半分）。段階の途中で終わっても確定する（M9）
      const rec = after.career.stages[after.career.stages.length - 1];
      if (e.stage === rec.stage) {
        assert.ok(Math.abs(e.tournamentScout - expectedTournamentScout(Dopa, rec)) < 1e-9, 'stageEnded.tournamentScout（大会ごとの最大）');
        assert.equal(rec.tournamentScout, e.tournamentScout);
      }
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
        assert.equal(e.year, d.year, 'draftDecision.year');
        // 指名漏れの自動の引退は、最後のドラフト（lastDraft）か戦力外（releaseCheck が同じ events にある）
        if (!d.drafted) assert.ok(before.pending.final || events.some((x) => x.type === 'releaseCheck' && x.released), '指名漏れの自動の引退は最後のドラフトか戦力外');
      } else {
        assert.ok(before.pending.options.includes(e.choice));
        assert.equal(e.choice, action.choice);
        assert.equal(e.kind, before.pending.kind);
        assert.equal(e.drafted, before.pending.drafted);
        assert.equal(e.rank, before.pending.rank);
        assert.equal(e.year, before.career.year, 'draftDecision.year');
      }
      if (e.drafted) assert.ok(e.choice === 'join' || e.choice === 'refuse');
      else assert.ok(e.choice === 'retire' || e.choice === 'continue');
    }
    if (e.type === 'draftBonus') assertBonus(Dopa, before, action, after, events, e);
    if (e.type === 'gameEnded') {
      const dd = events.find((x) => x.type === 'draftDecision');
      const rc = events.find((x) => x.type === 'releaseCheck');
      const joined = !!dd && dd.choice === 'join';
      assert.equal(e.ending, joined ? 'joined' : 'retired');
      assert.equal(e.saved, joined);
      assert.equal(e.drafted, e.saved, 'gameEnded.drafted は入団したかどうか');
      assert.equal(e.draftRank, joined ? dd.rank : null);
      // M9：終わり方の理由。入団 joined、決めてやめた quit、最後のドラフトで指名漏れ lastDraft、戦力外 released
      let reason;
      if (joined) reason = 'joined';
      else if (rc && rc.released) reason = 'released';
      else if (action.type === 'decideDraft') reason = 'quit';
      else reason = 'lastDraft';
      assert.equal(e.reason, reason, 'gameEnded.reason');
      if (reason === 'released') {
        const copy = Object.assign({}, rc);
        delete copy.type;
        assert.equal(JSON.stringify(e.release), JSON.stringify(copy), 'gameEnded.release は releaseCheck と同じ');
        assert.ok(events.findIndex((x) => x.type === 'stageEnded') >= 0 && events.findIndex((x) => x.type === 'stageEnded') < events.indexOf(e), '戦力外は gameEnded の前に stageEnded');
      } else assert.equal(e.release, null);
      if (reason === 'lastDraft') assert.ok(before.pending.final === true && before.pending.type === 'draft' && dd.drafted === false, 'lastDraft は最後のドラフトの指名漏れ');
      if (reason === 'quit') assert.ok(before.pending.options.includes('retire'));
      // route・draftAge：最後に受けたドラフト（戦力外で、その段階の最初のドラフトの前なら、その前の段階のドラフト）
      const stages = after.career.stages;
      let lastDraft = null;
      for (let i = stages.length - 1; i >= 0 && !lastDraft; i--) if (stages[i].draft) lastDraft = stages[i].draft;
      assert.equal(e.route, lastDraft.kind, 'gameEnded.route は最後に受けたドラフトの種類');
      if (dd) assert.equal(e.route, dd.kind);
      // 段階の途中で終わるとき（高卒社会人の3・4年目と、戦力外）：やめる・戦力外は stageEnded を出す。入団は出さない（api.md 7節）
      const rec = stages[stages.length - 1];
      const mid = rec.years.length < C.timeline.stages[rec.stage].spins;
      const hasStageEnded = events.some((x) => x.type === 'stageEnded');
      if (!joined && mid) assert.ok(hasStageEnded, '段階の途中の引退（やめる・戦力外）は stageEnded が付く');
      if (joined && mid) assert.ok(!hasStageEnded, '段階の途中の入団は stageEnded が付かない（api.md 7節の events の例）');
      // 入団のときだけ伸びる（draftBonus）。やめる・引退・戦力外では能力は変わらない
      // （年の終わりの戦力外は、その前のスピン・大会で能力が伸びているので、ドラフトの行動のときだけ比べる）
      if (!events.some((x) => x.type === 'draftBonus') && (action.type === 'draft' || action.type === 'decideDraft')) assert.equal(JSON.stringify(after.player.stats), JSON.stringify(before.player.stats), 'やめる・引退で能力が変わった');
    }
  }
  // phase の動き
  const ph = after.phase;
  const allowed = {
    chooseMode: ['create'], createPlayer: ['teammates'], chooseTeammates: ['spin'],
    chooseSchool: ['spin'], spin: ['spin', 'tournament', 'school', 'draft', 'result'],
    playTournament: ['spin', 'school', 'draft', 'result'], draft: ['draftChoice', 'result'], decideDraft: ['result', 'school', 'spin'],
  };
  assert.ok(allowed[action.type].includes(ph), action.type + ' のあとの phase ' + ph);
  // 年の終わり（spin・大会のあと）：社会人の戦力外だけが result になる。段階の途中のドラフトは draft（stageEnded なし）
  if ((action.type === 'spin' || action.type === 'playTournament') && ph === 'result') {
    assert.equal(after.ending.reason, 'released');
    assert.ok(before.career.stage === 'workHigh' || before.career.stage === 'workUniv', '年の終わりで終わるのは社会人の戦力外だけ');
  }
  if ((action.type === 'spin' || action.type === 'playTournament') && ph === 'draft') {
    const draftYears = DRAFT_YEARS[before.career.stage];
    assert.ok(draftYears.includes(before.career.year), 'ドラフトの学年だけ draft になる');
    assert.equal(after.pending.final, before.career.year === draftYears[draftYears.length - 1]);
    // 最後でないドラフトは段階を終えずに止まる（stageEnded を出さない）
    assert.equal(events.some((x) => x.type === 'stageEnded'), after.pending.final, '段階の途中のドラフトは stageEnded を出さない');
  }
  // draft のあと：高校・大学は選択の局面、社会人は終わり（M9：高卒社会人の3・4年目の指名漏れで戦力外に残ったときは選択の局面）
  if (action.type === 'draft') {
    const kind = before.pending.kind;
    const d = events.find((x) => x.type === 'draft');
    let want;
    if (kind === 'high' || kind === 'university') want = 'draftChoice';
    else if (d.drafted || before.pending.final) want = 'result';
    else want = events.some((x) => x.type === 'releaseCheck' && x.released) ? 'result' : 'draftChoice';
    assert.equal(ph, want, kind + ' のドラフトのあとの phase');
  }
  if (action.type === 'decideDraft') {
    const mid = before.pending.nextYear !== null;
    const want = action.choice === 'join' || action.choice === 'retire' ? 'result' : mid ? 'spin' : 'school';
    assert.equal(ph, want, 'decideDraft ' + action.choice + ' のあとの phase');
    if (mid && action.choice === 'continue') {
      // 高卒社会人の3・4年目の「続ける」：同じ段階の次の年の始め。所属・立場の記録・ゾーン・能力はそのまま。進学先は選び直さない
      assert.equal(before.pending.kind, 'workHigh');
      assert.equal(after.career.stage, before.career.stage);
      assert.equal(after.career.year, before.pending.nextYear);
      assert.equal(JSON.stringify(after.career.school), JSON.stringify(before.career.school), '所属は変わらない');
      assert.equal(after.career.stages.length, before.career.stages.length, '段階は増えない');
      assert.equal(JSON.stringify(after.player.stats), JSON.stringify(before.player.stats), '続けるだけでは能力は伸びない');
      assert.ok(!events.some((x) => x.type === 'routeDecided' || x.type === 'stageStarted' || x.type === 'stageEnded'), '続けるときは routeDecided・stageStarted・stageEnded を出さない');
      if (before.career.role === 'regular') assert.equal(after.career.role, 'regular', 'レギュラーのまま続く');
      assert.equal(after.pending.type, 'spin');
    }
  }
  // 段階の中で立場が戻らない（レギュラーは外れない）。同じ段階のまま年が進んだとき
  if (before.career && after.career && before.career.stage === after.career.stage && after.career.stages.length === before.career.stages.length && before.career.role === 'regular') {
    assert.equal(after.career.role, 'regular', 'レギュラーは同じ段階の中で外れない');
  }
}

// 終わり方の分類（通しプレイが新しい終わり方をすべて通ったかを数えるための名前）。
//   joined:high / joined:university / joined:workUniv / joined:workHigh:21（22・23）…… 入団（高卒社会人は入団の年齢つき）
//   quit:high / quit:university / quit:workHigh:21（22）…… 指名漏れのあとに「やめる」
//   lastDraft:workHigh:23 / lastDraft:workUniv …… 最後のドラフトの指名漏れ
//   released:workHigh:y1（y2・y3・y4）/ released:workUniv:y1 …… 戦力外（y3・y4 はドラフトのあと、y1・y2・workUniv の y1 はドラフトのない年）
function endingKey(state) {
  const e = state.ending;
  const st = e.stage;
  if (e.reason === 'released') return 'released:' + st + ':y' + e.release.year;
  if (e.reason === 'joined' || e.reason === 'quit') {
    const age = st === 'workHigh' ? ':' + e.draftAge : '';
    return e.reason + ':' + (st === 'workUniv' ? 'workUniv' : st) + age;
  }
  return 'lastDraft:' + st + (st === 'workHigh' ? ':' + e.draftAge : '');
}
// 新しい終わり方（M9）の一覧。通しプレイは回数を数えて、すべて1回以上通ることを確かめる
const NEW_ENDINGS = [
  'joined:workHigh:21', 'joined:workHigh:22', 'joined:workHigh:23', 'joined:workUniv',
  'quit:workHigh:21', 'quit:workHigh:22',
  'lastDraft:workHigh:23', 'lastDraft:workUniv',
  'released:workHigh:y1', 'released:workHigh:y2', 'released:workHigh:y3', 'released:workHigh:y4', 'released:workUniv:y1',
];
const OLD_ENDINGS = ['joined:high', 'joined:university', 'quit:high', 'quit:university'];
const ALL_ENDINGS = OLD_ENDINGS.concat(NEW_ENDINGS);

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
  const lastRec = records[records.length - 1];
  // 通算スピン数：終わった段階は全部の年、最後の段階は終えた年まで。最後の段階がいつ終わるかは終わり方で決まる
  const before = records.slice(0, -1).reduce((a, r) => a + STAGE_SPINS[r.stage], 0);
  assert.equal(total, before + lastRec.years.length, '通算スピン数');
  assert.ok(total >= C.timeline.minSpins && total <= C.timeline.maxSpins);
  const lastSpins = STAGE_SPINS[lastRec.stage];
  if (okRoute === 'high' || okRoute === 'university') assert.equal(lastRec.years.length, lastSpins, 'ドラフトまで全部の年を終える');
  else assert.ok(lastRec.years.length >= 1 && lastRec.years.length <= lastSpins);
  // ドラフトの結果と選択（段階ごとの全部。M9）：学年は企画書の表（高卒社会人は3・4・5年目）。
  // 段階の最後より前のドラフトは、高卒社会人の3・4年目の指名漏れで「続ける」を選んだものだけ
  for (const r of records) {
    assert.equal(JSON.stringify(r.drafts.map((d) => d.year)), JSON.stringify(DRAFT_YEARS[r.stage].slice(0, r.drafts.length)), r.stage + ' のドラフトの学年');
    assert.equal(JSON.stringify(r.draft), JSON.stringify(r.drafts.length ? r.drafts[r.drafts.length - 1] : null));
    r.drafts.slice(0, -1).forEach((d) => {
      assert.equal(r.stage, 'workHigh', '最後でないドラフトは高卒社会人だけ');
      assert.equal(d.drafted, false, '続けたのは指名漏れのとき');
      assert.equal(d.decision, 'continue');
    });
    if (r !== lastRec && r.draft) {
      assert.equal(r.draft.decision, r.draft.drafted ? 'refuse' : 'continue', r.stage + ' のドラフトの選択');
      assert.ok(r.stage === 'high' || r.stage === 'university', '途中で進めるのは高校・大学のドラフトだけ');
    }
    if (r.stage === 'workHigh' || r.stage === 'workUniv') for (const d of r.drafts) assert.equal(d.age, DRAFT_AGE[d.kind][d.year]);
  }
  const withDraft = records.filter((r) => r.draft);
  assert.ok(withDraft.length >= 1, '高校のドラフトは必ず受ける');
  const lastDraftRec = withDraft[withDraft.length - 1];
  const lastDraft = lastDraftRec.draft;
  // 終わり方の理由ごとの形（M9）
  assert.ok(['joined', 'quit', 'lastDraft', 'released'].includes(end.reason));
  if (end.reason === 'joined') {
    assert.equal(lastDraftRec, lastRec, '入団は最後の段階のドラフト');
    assert.equal(lastDraft.decision, 'join');
    assert.equal(lastDraft.drafted, true);
  } else if (end.reason === 'quit') {
    assert.equal(lastDraftRec, lastRec, 'やめるのは最後の段階のドラフトのあと');
    assert.equal(lastDraft.decision, 'retire');
    assert.equal(lastDraft.drafted, false, 'やめるのは指名漏れのとき');
    assert.ok(['high', 'university', 'workHigh'].includes(lastRec.stage));
    if (lastRec.stage === 'workHigh') assert.ok(lastDraft.year === 3 || lastDraft.year === 4, '高卒社会人でやめられるのは3・4年目（5年目は選択なしで引退）');
  } else if (end.reason === 'lastDraft') {
    assert.equal(lastDraftRec, lastRec);
    assert.equal(lastDraft.decision, 'retire');
    assert.equal(lastDraft.drafted, false);
    const dy = DRAFT_YEARS[lastRec.stage];
    assert.ok(lastRec.stage === 'workHigh' || lastRec.stage === 'workUniv', '最後のドラフトの指名漏れで引退するのは社会人だけ');
    assert.equal(lastDraft.year, dy[dy.length - 1], '最後のドラフト（高卒社会人5年目・大卒社会人2年目）');
    assert.equal(lastRec.years.length, lastSpins);
  } else {
    // 戦力外：社会人だけ。ドラフトのあと（3・4年目の指名漏れ）か、ドラフトのない年の終わり
    assert.ok(lastRec.stage === 'workHigh' || lastRec.stage === 'workUniv');
    const rc = end.release;
    assert.equal(rc.stage, lastRec.stage);
    assert.equal(rc.year, lastRec.years.length, '戦力外になった年が最後の年');
    assert.ok(rc.year < lastSpins, '最後の年は戦力外にならない');
    if (DRAFT_YEARS[lastRec.stage].includes(rc.year)) {
      assert.equal(lastRec.drafts.length, DRAFT_YEARS[lastRec.stage].indexOf(rc.year) + 1, '戦力外はその年のドラフトのあと');
      assert.equal(lastDraftRec, lastRec);
      assert.equal(lastDraft.year, rc.year);
      assert.equal(lastDraft.drafted, false, '指名されたら戦力外の判定はしない');
      assert.equal(lastDraft.decision, 'retire');
    } else {
      assert.equal(lastRec.drafts.length, DRAFT_YEARS[lastRec.stage].filter((y) => y < rc.year).length, 'ドラフトのない年の戦力外');
      assert.equal(lastRec.drafts.length, 0, 'ドラフトのない年の戦力外は、その段階の最初のドラフトの前');
      // 最初のドラフトの前の戦力外：route・draftAge はその前の段階のドラフト（高卒社会人なら高校、大卒社会人なら大学）
      assert.equal(end.route, lastRec.stage === 'workHigh' ? 'high' : 'university', '最初のドラフトの前の戦力外の route');
      assert.equal(end.draftAge, lastRec.stage === 'workHigh' ? 18 : 22, '最初のドラフトの前の戦力外の draftAge');
    }
    assert.equal(JSON.stringify(lastRec.years[lastRec.years.length - 1].release), JSON.stringify(rc), '戦力外の判定は YearRecord と Ending で同じ');
    // 戦力外になる前の年の判定は、すべて残留
    lastRec.years.slice(0, -1).forEach((y) => { if (y.release) assert.equal(y.release.released, false); });
  }
  // ending（docs/api.md 4節 Ending）
  assert.equal(end.stage, state.career.stage);
  assert.equal(end.route, lastDraft.kind, 'ending.route は最後に受けたドラフトの種類');
  assert.equal(end.drafted, joined);
  assert.equal(end.draftRank, joined ? lastDraft.rank : null);
  assert.equal(end.draftAge, lastDraft.age, 'ending.draftAge は最後に受けたドラフトの年齢');
  assert.equal(end.draftAge, DRAFT_AGE[lastDraft.kind][lastDraft.year]);
  assert.equal(end.joinBonus, joined ? JOIN_BONUS[lastDraft.rank - 1] : null);
  assert.ok(Math.abs(end.overall - Dopa.view.overall(state.player.stats)) < 1e-9, 'ending.overall');
  assert.equal(
    JSON.stringify(end.refused),
    JSON.stringify(withDraft.filter((r) => r.draft.decision === 'refuse').map((r) => ({ kind: r.draft.kind, rank: r.draft.rank }))),
    'ending.refused'
  );
  // 経歴の各段階の年数：終わった段階は全部。最後の段階は終えた年まで（上で確認）
  for (const r of records.slice(0, -1)) assert.equal(r.years.length, C.timeline.stages[r.stage].spins);
  // 戦力外の判定の記録：判定した年は release が入り、判定しない年・最後の年は null。戦力外は最後の年だけ
  for (const r of records) {
    r.years.forEach((y, i) => {
      const hasBase = (RELEASE_BASE[r.stage] || [])[i] !== undefined;
      const draftYear = DRAFT_YEARS[r.stage].includes(y.year);
      if (y.release) {
        assert.ok(hasBase, r.stage + ' ' + y.year + '年目は判定しない学年');
        if (draftYear) assert.equal(r.drafts[DRAFT_YEARS[r.stage].indexOf(y.year)].drafted, false, '指名されたら判定しない');
      } else if (hasBase && !draftYear) assert.ok(false, r.stage + ' ' + y.year + '年目の終わりに戦力外の判定がない');
    });
  }
  // 引退・入団どちらでも、保存データを作る関数の答えが state.result と同じ（引退は null）
  assert.equal(JSON.stringify(Dopa.engine.toSavedPlayer(state)), JSON.stringify(res));
  if (log) assertLog(Dopa, state, log, end, joined, records, withDraft);
  if (!joined) return okRoute;

  // ここから入団した選手（SavedPlayer）
  assert.equal(res.mode, expectedMode);
  assert.equal(res.drafted, true, '保存するのは入団した選手だけ');
  assert.ok(Number.isInteger(res.draftRank) && res.draftRank >= 1 && res.draftRank <= 6, '指名順位は1〜6（育成はない）: ' + res.draftRank);
  assert.ok(!('team' in res), 'SavedPlayer に球団（team）がある（D-057）');
  assert.equal(res.draftRank, lastDraft.rank);
  assert.equal(res.route, lastDraft.kind, 'route は入団したドラフトの種類');
  assert.equal(res.route, stageList[stageList.length - 1], 'route は最後の段階');
  assert.equal(res.draftAge, lastDraft.age, 'draftAge は入団した年齢（高卒社会人は 21・22・23）');
  assert.equal(res.career.length, records.length);
  // 経歴：tiers・roles は段階の年数ぶん（途中で入団したら、残りの年は null）。drafts は段階のドラフトの全部
  res.career.forEach((c, i) => {
    const rec = records[i];
    assert.equal(c.tiers.length, STAGE_SPINS[c.stage], c.stage + ' の tiers の長さ');
    assert.equal(JSON.stringify(c.tiers), JSON.stringify(Array.from({ length: STAGE_SPINS[c.stage] }, (_, k) => (rec.years[k] ? rec.years[k].tier : null))), c.stage + ' の tiers');
    assert.ok(Array.isArray(c.roles) && c.roles.length === c.tiers.length, c.stage + ' の roles は tiers と同じ長さ');
    c.roles.forEach((r, k) => assert.equal(r, rec.years[k] ? rec.years[k].role : null, c.stage + ' の roles'));
    assert.equal(JSON.stringify(Dopa.save.careerRoles(c)), JSON.stringify(c.roles));
    assert.equal(c.draft ? c.draft.decision : null, rec.draft ? rec.draft.decision : null, c.stage + ' の draft.decision');
    assert.equal(c.drafts.length, rec.drafts.length, c.stage + ' の drafts');
    assert.equal(JSON.stringify(Dopa.save.careerDrafts(c)), JSON.stringify(c.drafts));
    c.drafts.forEach((d, k) => {
      assert.ok(d.decision === 'join' || d.decision === 'refuse' || d.decision === 'continue', '保存される選択は join・refuse・continue');
      assert.ok(Number.isInteger(d.rank) || d.rank === null);
      assert.ok(!('team' in d));
      assert.equal(d.year, rec.drafts[k].year);
      assert.equal(d.age, rec.drafts[k].age);
      assert.equal(d.kind, rec.drafts[k].kind);
      assert.equal(d.drafted, rec.drafts[k].drafted);
      assert.equal(d.decision, rec.drafts[k].decision);
    });
    assert.equal(JSON.stringify(c.draft), JSON.stringify(c.drafts.length ? c.drafts[c.drafts.length - 1] : null), 'draft は drafts の最後');
    assert.equal(c.bestTier, rec.bestTier);
  });
  // 保存する能力・総合は、入団時の伸びのあとの値（小数第2位に丸める）。draftBonus と一致する
  const dec = C.save.statDecimals;
  const rnd = (v) => Math.round(v * 10 ** dec) / 10 ** dec;
  for (const k of C.player.stats[state.player.kind]) {
    assert.equal(res.stats[k], rnd(state.player.stats[k]), k + ' の保存値');
    // M14（X5）：突破した能力は 0〜120、ほかはモードの上限まで
    assert.ok(res.stats[k] >= 0 && res.stats[k] <= capOfStat(state.player, k, expectedMode), k + ' の保存値が範囲外: ' + res.stats[k]);
  }
  assert.ok(Math.abs(res.overall - rnd(Dopa.view.overall(state.player.stats))) < 0.011);
  // SavedPlayer の版（M14、X5、D-151 (7)）：丸めたあとの能力か総合が100を超える選手だけ v: 2、ほかは今までどおり v: 1
  const over = res.overall > 100 || Object.keys(res.stats).some((k) => res.stats[k] > 100);
  assert.equal(res.v, over ? 2 : 1, 'SavedPlayer.v（100超の能力か総合があれば 2）');
  if (expectedMode !== 'normal') assert.equal(res.v, 1, '接待・超接待は突破しないので v: 1');
  // 伸びしろ補正（M9：高卒社会人は入団の年齢ごと。企画書の表 +3・+2・+1。接待・超接待は 0）
  assert.equal(res.potentialAdjust, expectedPotential(res), '伸びしろ補正（' + res.route + ' ' + res.draftAge + '歳 ' + res.mode + '）');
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

// 伸びしろ補正の期待値（企画書「チームメイト」の表。D-024・D-075）：通常モードだけ。入団したドラフトの種類で、
// 高卒社会人は入団の年齢で（21歳 +3、22歳 +2、23歳 +1）。接待・超接待は 0
function expectedPotential(res) {
  if (res.mode !== 'normal') return 0;
  const base = { high: 8, university: 3, workHigh: 3, workUniv: 0 }[res.route];
  if (res.route === 'workHigh') return { 21: 3, 22: 2, 23: 1 }[res.draftAge];
  return base;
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
  // ドラフトの流れ：draft の数 = 段階のドラフトの全部（M9：高卒社会人は最大3つ）。draftDecision は draft ごとに1つ。
  // draftBonus は入団のときだけ1つ
  const allDrafts = records.flatMap((r) => r.drafts);
  const draftEvs = evs.filter((e) => e.type === 'draft');
  assert.equal(draftEvs.length, allDrafts.length);
  const decisions = evs.filter((e) => e.type === 'draftDecision');
  assert.equal(decisions.length, draftEvs.length, 'draftDecision は draft ごとに1つ');
  assert.equal(evs.filter((e) => e.type === 'draftBonus').length, joined ? 1 : 0, '入団時の伸びは入団のときだけ（拒否・やめる・進むでは出ない）');
  // 段階が変わる進み方（refuse・continue。M9：高卒社会人の段階の中の continue は routeDecided を出さない）。
  // 段階は 小学 → 中学 → 高校（ドラフトなし）のあとの 高校 → 大学・社会人 → … だけが routeDecided を伴う
  assert.equal(evs.filter((e) => e.type === 'routeDecided').length, records.length - 3, '段階をまたぐ進み方のたびに routeDecided（段階の中の続けるには出ない）');
  draftEvs.forEach((d, i) => {
    assert.equal(d.kind, allDrafts[i].kind);
    assert.equal(decisions[i].kind, d.kind);
    assert.equal(decisions[i].choice, allDrafts[i].decision, d.kind + ' の draftDecision と経歴の decision');
    assert.equal(d.rank, allDrafts[i].rank);
    assert.equal(d.drafted, allDrafts[i].drafted);
    assert.equal(d.year, allDrafts[i].year);
    assert.equal(d.age, allDrafts[i].age);
    assert.equal(decisions[i].year, d.year);
  });
  // stageEnded：段階ごとに1つ。ただし段階の途中の入団（高卒社会人の3・4年目の指名）は出さない
  const lastRec = records[records.length - 1];
  const midJoin = joined && lastRec.years.length < STAGE_SPINS[lastRec.stage];
  const stageEnded = evs.filter((e) => e.type === 'stageEnded');
  assert.equal(stageEnded.length, records.length - (midJoin ? 1 : 0), 'stageEnded の数（段階の途中の入団は出さない）');
  stageEnded.forEach((e, i) => {
    assert.equal(e.stage, records[i].stage);
    assert.equal(e.bestTier, records[i].bestTier);
    assert.equal(e.tournamentScout, records[i].tournamentScout);
  });
  if (midJoin) assert.equal(lastRec.tournamentScout, null, '段階の途中の入団では、その段階の大会の実績は確定しない（stageEnded が出ないため）');
  // 戦力外の判定（releaseCheck）：YearRecord.release と1対1。戦力外は最後の1回だけ
  const rcs = evs.filter((e) => e.type === 'releaseCheck');
  const recorded = records.flatMap((r) => r.years.filter((y) => y.release).map((y) => y.release));
  assert.equal(rcs.length, recorded.length, 'releaseCheck の数 = YearRecord.release の数');
  rcs.forEach((e, i) => {
    const copy = Object.assign({}, e);
    delete copy.type;
    assert.equal(JSON.stringify(copy), JSON.stringify(recorded[i]));
    assert.equal(e.released, i === rcs.length - 1 && end.reason === 'released', '戦力外は最後の判定だけ、戦力外で終わったときだけ');
  });
  // 並び：draft → draftDecision →（draftBonus →）gameEnded / routeDecided
  const names = evs.filter((e) => ['draft', 'draftDecision', 'draftBonus', 'routeDecided', 'gameEnded'].includes(e.type)).map((e) => e.type);
  const gameEnded = evs.find((e) => e.type === 'gameEnded');
  assert.equal(gameEnded.ending, end.type);
  assert.equal(gameEnded.saved, end.saved);
  assert.equal(gameEnded.route, end.route);
  assert.equal(gameEnded.reason, end.reason);
  assert.equal(JSON.stringify(gameEnded.release), JSON.stringify(end.release));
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
    // M15（Y2、D-168 (1)）：小学の大会は小1から毎年、出られるのは小1〜小5はレギュラーだけ、小6はレギュラーとベンチ入り（ベンチ外は出られない）。
    // 出られない年は、その学年の大会はない扱い（小1〜小5は tournamentSkipped も出ない）。年の立場と大会の有無を、config の学年の表から別に突き合わせる
    if (c.stage === 'elementary') {
      const KC = Dopa.config.schools.types.kids;
      const years = Dopa.config.timeline.stages.elementary.tournamentYears;
      c.years.forEach((y, j) => {
        const year = j + 1;
        const should = years.includes(year) && (y.role === 'regular' || (y.role === 'bench' && year >= (KC.benchTournamentFromYear || KC.tournamentFromYear))) && year >= KC.tournamentFromYear;
        assert.equal(y.tier !== null, should, '小' + year + ' の大会（立場 ' + y.role + '）：出た = ' + should);
      });
    }
  });
  // YearRecord が events と合う（ケガ・ゾーン・大会・立場）
  const yearsByStage = [];
  let st = -1;
  for (const e of evs) {
    if (e.type === 'stageStarted') { yearsByStage.push([]); st++; }
    if (e.type === 'yearStarted') yearsByStage[st].push({ injured: false, tier: null, zone: null, role: null });
    if (e.type === 'regularCheck') yearsByStage[st][yearsByStage[st].length - 1].role = e.role;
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
      // regularCheck のある年は、その role が YearRecord.role。ない年（レギュラー済み・確定の2年目以降）は直前の年の立場がレギュラー
      if (yearsByStage[i][j].role !== null) assert.equal(y.role, yearsByStage[i][j].role, rec.stage + ' ' + (j + 1) + '年目の role');
      else assert.equal(y.role, 'regular', rec.stage + ' ' + (j + 1) + '年目：regularCheck がないのはレギュラーのとき');
    });
  });
}

module.exports = { teammateBonusCeiling, m15Config, abilityLengthLimit, assertPlain, loadEngine, makeRand, playThrough, assertResult, assertState, deepFreeze, json, typesOf, GRAMMAR, backDetour, rerollDetour, endingKey, NEW_ENDINGS, OLD_ENDINGS, ALL_ENDINGS, expectedPotential, expectedTournamentScout };
