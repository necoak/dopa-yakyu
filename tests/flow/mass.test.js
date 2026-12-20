'use strict';
// 通しプレイの大量実行（T-304）。エンジンをランダムな操作で最後まで何度も遊ばせ、不変の性質が保たれることを確かめる。
//
// 回数：環境変数 DOPA_FLOW_N（既定 600）。1万回は次のコマンドで実行する（実測の時間は docs/qa/log.md）。
//   DOPA_FLOW_N=10000 node --test tests/flow/mass.test.js
// DOPA_FLOW_SEED は最初のシード（既定 100000。1回ごとに +1）。別の範囲を回したいときに変える。
// DOPA_FLOW_VERBOSE=1 を付けると、進み具合と集計を標準エラーに出す。
//
// 組み合わせ：3モード × 投手・野手 × smart・random（12通り）を順に回し、1回ごとに違うシードを使う。
// チームメイトは 0〜3 人。「名鑑」（Store）を実際の保存と同じ形で持ち、そこから選ぶ：
//   入団した選手だけを Dopa.save.addPlayer で名鑑に足し（D-053：引退した選手は保存しない）、一定回数ごとに
//   serialize → parse で往復して読み直す。接待・超接待で作った選手も名鑑に入るので、チームメイトにも選ばれる（D-006）。
//   名鑑は100人まで（M14 の X1。前は20人、D-058）。超えたら古い順に消す（利用者が名鑑で消すのと同じ）。
// M14（T-1402、X3）：引き直しを混ぜる（opts.reroll。helpers.js の rerollDetour）。抽選の結果で0〜3回引き直し、4回目の BAD_PHASE、戻って同じ入力で作り直すと同じ選手・回数が戻らない、を毎回確かめる。
// M6（D-053〜D-058）：random の方針でドラフトのあとの選択の4通り（入団・拒否・やめる・進む）と社会人の自動の
//   入団・引退がすべて通る。入団時の伸び（draftBonus）は半減・モードの上限・モードの成長の補正を別に計算して照らす（helpers.js）。
// M9（D-074〜D-078、T-911）：立場（レギュラー・ベンチ入り・ベンチ外）、高卒社会人の最長5年と毎年のドラフト、戦力外、3・4年目の
//   やめる／続ける。終わり方（endingKey）を数え、回数が十分なら（N が 3000 以上）新しい終わり方がすべて通っていることを確かめる。
// 各 step の性質は helpers.js（状態が素の JSON、phase と pending、能力の範囲、events の並び、特殊能力の増減、
// 年表とスピン数、ルート、SavedPlayer の往復、入力を書き換えない、同じ入力なら同じ結果）。ここではそれに加えて：
//   チームメイトの並び・評価・成長ボーナスの上限・継承、伸びしろ補正の表（D-024）、名鑑の往復と上限（D-008）、
//   一部の回での再現性・途中から JSON で写して続ける・凍結した state・正しくない行動で state が変わらないこと
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, playThrough, assertResult, makeRand, json, endingKey, ALL_ENDINGS, expectedPotential, teammateBonusCeiling } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const MODES = Object.keys(C.modes);
const KINDS = ['batter', 'pitcher'];
const POLICIES = ['smart', 'random'];
const COMBOS = [];
for (const mode of MODES) for (const kind of KINDS) for (const policy of POLICIES) COMBOS.push({ mode, kind, policy });

const N = Math.max(1, parseInt(process.env.DOPA_FLOW_N, 10) || 600);
const VERBOSE = !!process.env.DOPA_FLOW_VERBOSE;
const SEED0 = Number.isInteger(parseInt(process.env.DOPA_FLOW_SEED, 10)) ? parseInt(process.env.DOPA_FLOW_SEED, 10) : 100000;

// 周期的に行う、重い確認の間隔（素数にして、組み合わせの周期 12 とずらす）
const EVERY_REPLAY = 97; // 同じシード・同じ操作でもう一度遊び、最後の state まで一致
const EVERY_RESUME = 211; // 途中の state を JSON で写して続ける
const EVERY_FREEZE = 53; // 深く凍結した state で遊ぶ
const EVERY_BADACTION = 61; // 各局面で、正しくない行動が例外で state を変えない
const EVERY_STORE_ROUNDTRIP = 40; // 名鑑を serialize → parse で往復

const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.code || 'NOCODE:' + e.message;
  }
  return null;
};

function log(...a) {
  if (VERBOSE) process.stderr.write(a.join(' ') + '\n');
}

// 評価・成長ボーナス・継承・伸びしろ補正の確認（チームメイトを連れた1プレイ）
function assertTeammates(state, chosen, stats) {
  const mates = state.teammates;
  assert.equal(mates.length, chosen.length, 'チームメイトの人数');
  assert.ok(mates.length <= C.teammates.maxCount);
  assert.equal(JSON.stringify(mates.map((t) => t.id)), JSON.stringify(chosen.map((t) => t.id)), 'チームメイトの並び');
  if (state.result) assert.equal(JSON.stringify(state.result.teammates.map((t) => t.id)), JSON.stringify(chosen.map((t) => t.id)), '結果のチームメイトの並び');
  let sum = 0;
  mates.forEach((t, i) => {
    const saved = chosen[i];
    const ev = Dopa.engine.teammateEval(saved);
    assert.equal(JSON.stringify(t.eval), JSON.stringify(ev), 'チームメイトの評価が teammateEval と違う');
    // 接待・超接待で作った選手には伸びしろ補正を付けない（D-024）。保存する選手は入団した選手だけ（D-053）
    if (saved.mode !== 'normal') assert.equal(t.eval.potentialAdjust, 0, '接待で作った選手に伸びしろ補正が付いた');
    else assert.equal(t.eval.potentialAdjust, saved.potentialAdjust);
    assert.equal(t.eval.score, t.eval.overall + t.eval.potentialAdjust);
    // M8：相性（D-068）。合計は「1人あたりのボーナス（ランク＋頼れる先輩）× 相性の倍率」の和に上限
    const mt = Dopa.engine.teammateMatch(state.player, saved);
    assert.equal(JSON.stringify(t.match), JSON.stringify(mt), '相性が teammateMatch と違う');
    assert.equal(t.match.baseBonus, t.eval.bonus);
    assert.equal(t.match.mult, C.teammates.positionMatch[t.match.type].mult);
    assert.equal(t.match.type, saved.position === state.player.position ? 'same' : saved.kind === state.player.kind ? 'otherField' : 'cross');
    sum += t.match.bonus;
    // 「高卒で入団」は入団したドラフト（route）で決める。高校で指名を拒否してあとで入団した選手は高卒ではない（継承率 +5% が付かない）
    assert.equal(t.highSchoolDrafted, saved.route === 'high', '高卒で入団の判定: route ' + saved.route);
    if (saved.career.some((c) => c.draft && c.draft.kind === 'high' && c.draft.decision === 'refuse')) assert.equal(t.highSchoolDrafted, false, '高校で拒否した選手は高卒ではない');
    if (saved.career.some((c) => c.draft && c.draft.decision === 'refuse')) stats.refusedMates++;
    stats.mates[saved.mode] = (stats.mates[saved.mode] || 0) + 1;
    assert.equal(saved.drafted, true, '名鑑に入団していない選手がいる');
    // 1人から受け継ぐのは1つまで。マイナスでない、相手が持っていた能力
    if (t.inherited !== null) {
      assert.ok(saved.abilities.includes(t.inherited), '相手が持っていない能力を受け継いだ');
      const mine = state.player.abilities.filter((a) => a.source === 'inherit' && a.from.id === t.id);
      assert.equal(mine.length, 1, '受け継いだ能力が本人にない');
      assert.equal(mine[0].id, t.inherited);
      stats.inherited++;
    } else {
      assert.equal(state.player.abilities.filter((a) => a.source === 'inherit' && a.from && a.from.id === t.id).length, 0);
    }
  });
  // M16（Q2）：合計に上限はない（bonusCap が null）。数のときは今までどおり和に上限。null のときの天井は人数 × 最大のボーナスで、それ以下
  const ceiling = teammateBonusCeiling(C);
  assert.ok(state.teammateBonus <= ceiling + 1e-9, '成長ボーナスが上限（天井）を超えた: ' + state.teammateBonus);
  assert.ok(state.teammateBonus >= 0);
  const expectedBonus = C.teammates.bonusCap === null ? sum : Math.min(C.teammates.bonusCap, sum);
  assert.ok(Math.abs(state.teammateBonus - expectedBonus) < 1e-9, '成長ボーナスの合計（相性のあとの和。上限が数ならそれで切る）: ' + state.teammateBonus + ' / ' + sum);
  assert.ok(Math.abs(state.teammateBonus - Dopa.engine.teammateBonusTotalFor(state.player, chosen)) < 1e-9, 'teammateBonusTotalFor と違う');
  assert.equal(new Set(mates.map((t) => t.id)).size, mates.length, 'チームメイトに同じ選手が2枠');
  assert.equal(state.player.abilities.filter((a) => a.source === 'inherit').length, mates.filter((t) => t.inherited !== null).length);
}

// 伸びしろ補正の表（保存する値）。入団したドラフトの種類で決まる（M9：高卒社会人は入団の年齢ごとに +3・+2・+1）。
// 「指名されなかった −5」はない（D-053）。期待値は企画書の表（helpers.js の expectedPotential）で別に決める
function assertPotential(res) {
  const t = C.teammates.potentialAdjust;
  assert.ok(!('undrafted' in t), '伸びしろ補正の表に undrafted が残っている');
  assert.equal(res.potentialAdjust, expectedPotential(res), res.mode + ' ' + res.route + ' ' + res.draftAge + '歳の伸びしろ補正');
  assert.equal(res.potentialAdjust, res.mode !== 'normal' ? 0 : res.route === 'workHigh' && C.teammates.potentialAdjustByAge.workHigh[res.draftAge] !== undefined ? C.teammates.potentialAdjustByAge.workHigh[res.draftAge] : t[res.route]);
}

// 各局面で、正しくない行動が例外になり、state が変わらない
function badActionCheck(s, pool) {
  const E = Dopa.engine;
  const before = JSON.stringify(s);
  const t = s.pending.type;
  const wrong = [
    { type: 'chooseMode', mode: 'normal' },
    { type: 'createPlayer', name: 'ドパ', position: 'short' },
    { type: 'chooseTeammates', teammates: [] },
    { type: 'chooseSchool', index: 0 },
    { type: 'spin' },
    { type: 'playTournament' },
    { type: 'draft' },
    { type: 'decideDraft', choice: 'join' },
  ].filter((a) => a.type !== t);
  // back（M8）：戻れない局面（mode と1年目以降）では BAD_PHASE。戻れる局面（create・teammates）ではあとで別に確かめる
  if (!s.pending.canBack) wrong.push({ type: 'back' });
  for (const a of wrong) assert.equal(code(() => E.step(s, a)), 'BAD_PHASE', JSON.stringify(a) + ' in ' + s.phase);
  for (const a of [null, undefined, 5, 'spin', {}, { type: 1 }, { type: 'nope' }, [], { type: '__proto__' }, { type: 'constructor' }]) {
    const c = code(() => E.step(s, a));
    assert.ok(c === 'BAD_PHASE' || c === 'BAD_ACTION', 'でたらめな行動 ' + JSON.stringify(a) + ' → ' + c);
  }
  const inside = {
    chooseMode: [{ type: 'chooseMode', mode: 'hard' }, { type: 'chooseMode' }],
    createPlayer: [{ type: 'createPlayer', name: '', position: 'short' }, { type: 'createPlayer', name: 'ドパ', position: 'nope' }, { type: 'createPlayer', name: '123456789', position: 'short' }],
    chooseTeammates: [{ type: 'chooseTeammates', teammates: pool.slice(0, 4) }, { type: 'chooseTeammates', teammates: [pool[0], pool[0]] }, { type: 'chooseTeammates', teammates: [pool[1], pool[2], pool[1]] }, { type: 'chooseTeammates', teammates: 'x' }, { type: 'chooseTeammates', teammates: [null] }],
    chooseSchool: [{ type: 'chooseSchool', index: -1 }, { type: 'chooseSchool', index: 4 }, { type: 'chooseSchool', index: NaN }], // M15：候補は4つ（index 0〜3）。4 は範囲の外
    spin: [],
    playTournament: [],
    draft: [],
    // 指名なら retire・continue が、指名漏れなら join・refuse が選べない。形の違う選択も BAD_ACTION
    decideDraft: [
      { type: 'decideDraft', choice: (s.pending.options || []).includes('join') ? 'retire' : 'join' },
      { type: 'decideDraft', choice: (s.pending.options || []).includes('join') ? 'continue' : 'refuse' },
      { type: 'decideDraft' }, { type: 'decideDraft', choice: 'nope' }, { type: 'decideDraft', choice: 0 }, { type: 'decideDraft', choice: ['join'] },
    ],
  }[t];
  for (const a of inside) assert.equal(code(() => E.step(s, a)), 'BAD_ACTION', JSON.stringify(a).slice(0, 80));
  assert.equal(JSON.stringify(s), before, '正しくない行動で state が変わった');
}

test('通しプレイの大量実行（DOPA_FLOW_N 回。既定 600）：例外なし、不変の性質がすべて保たれる', () => {
  const started = Date.now();
  const rand = makeRand(20240611);
  const stats = {
    runs: 0, steps: 0, routes: {}, joined: 0, retired: 0, mates: {}, matesCount: [0, 0, 0, 0], inherited: 0, overLimit: 0,
    choices: { join: 0, refuse: 0, retire: 0, continue: 0, autoJoin: 0, autoRetire: 0 }, refusedThenJoined: 0, ranks: [0, 0, 0, 0, 0, 0],
    bonusHalved: 0, bonusCapped: 0, maxStoreCount: 0, refusedMates: 0,
    detours: { back1: 0, back2: 0, modeAgain: 0, badPhase: 0, jsonCopy: 0, rerolls: 0, rerollRuns: 0, rerollBack: 0, rerollLimit: 0 },
    replay: 0, resume: 0, freeze: 0, badAction: 0, storeRoundtrip: 0, idCollisions: 0, maxStoreBytes: 0,
    endings: {}, continues: { 3: 0, 4: 0 }, roleYears: { regular: 0, bench: 0, out: 0 }, elementaryRoles: { regular: 0, bench: 0, out: 0 },
    benchTournaments: 0, benchOnlyStages: 0, midJoin: 0, maxSpins: 0, yearEndReleaseKept: 0,
  };
  const ids = new Set();
  let store = Dopa.save.emptyStore();
  const add = (res) => {
    const r = Dopa.save.addPlayer(store, res);
    store = r.store;
    stats.maxStoreCount = Math.max(stats.maxStoreCount, store.players.length);
    if (r.overLimit) stats.overLimit++;
    // 上限を超えたら、名鑑の古い選手から消す（利用者が名鑑で消すのと同じ）
    while (store.players.length > C.save.maxPlayers) store = Dopa.save.removePlayer(store, store.players[0].id);
  };

  for (let i = 0; i < N; i++) {
    const combo = COMBOS[i % COMBOS.length];
    const seed = SEED0 + i;

    // 名鑑から 0〜3 人を選ぶ（名鑑が足りなければ、いる分だけ）。名鑑から選ぶので、保存して読み直した形の選手になる
    const want = rand.int(0, 3);
    const pool = store.players.slice();
    const chosen = [];
    while (chosen.length < want && pool.length > 0) chosen.push(pool.splice(rand.int(0, pool.length - 1), 1)[0]);
    const poolForBad = store.players.slice(0, 4);

    // back：始めるまでの局面で戻る行動をはさむ（M8、D-070。helpers.js の backDetour）
    const opts = { seed, mode: combo.mode, kind: combo.kind, policy: combo.policy, teammates: json(chosen), back: true, reroll: true };
    if (i % EVERY_FREEZE === 0) opts.freeze = true;
    const states = [];
    const actions = [];
    if (i % EVERY_RESUME === 0) opts.onStep = (st, a) => { states.push(st); actions.push(a); };
    if (i % EVERY_BADACTION === 0 && poolForBad.length === 4) opts.beforeStep = (st) => badActionCheck(st, poolForBad);

    const r = playThrough(Dopa, opts);
    const res = r.state.result; // 入団したときだけ SavedPlayer。引退（やめる・社会人で指名漏れ）は null
    const joined = r.state.ending.type === 'joined';
    const route = assertResult(Dopa, r.state, combo.mode, r.log);
    assert.equal(r.state.player.kind, combo.kind);
    assertTeammates(r.state, chosen, stats);
    if (res) assertPotential(res);
    if (ids.has(r.state.player.id)) stats.idCollisions++;
    ids.add(r.state.player.id);
    for (const l of r.log) {
      for (const e of l.events) {
        if (e.type === 'draftDecision') stats.choices[e.auto ? (e.choice === 'join' ? 'autoJoin' : 'autoRetire') : e.choice]++;
        if (e.type === 'draftDecision' && e.kind === 'workHigh' && e.choice === 'continue') stats.continues[e.year]++;
        if (e.type === 'draftBonus') {
          stats.ranks[e.rank - 1]++;
          if (e.halved.length) stats.bonusHalved++;
          if (e.capped.length) stats.bonusCapped++;
        }
      }
    }
    if (r.state.ending.refused.length > 0 && joined) stats.refusedThenJoined++;
    {
      const ek = endingKey(r.state);
      stats.endings[ek] = (stats.endings[ek] || 0) + 1;
      stats.maxSpins = Math.max(stats.maxSpins, r.state.career.spin);
      for (const rec of r.state.career.stages) {
        for (const y of rec.years) {
          stats.roleYears[y.role]++;
          if (rec.stage === 'elementary') stats.elementaryRoles[y.role]++;
          if (y.tier !== null && y.role === 'bench') stats.benchTournaments++;
          if (y.release && !y.release.released) stats.yearEndReleaseKept++;
        }
        const tiers = rec.years.filter((y) => y.tier !== null);
        if (tiers.length > 0 && tiers.every((y) => y.role === 'bench')) {
          stats.benchOnlyStages++;
          // ベンチ入りでしか出ていない段階にも −3 は付かない（出場扱い）
          assert.ok(rec.tournamentScout === null || rec.tournamentScout > -3, 'ベンチ入りだけで出た段階に −3 が付いた');
        }
      }
      const lr = r.state.career.stages[r.state.career.stages.length - 1];
      if (joined && lr.years.length < C.timeline.stages[lr.stage].spins) stats.midJoin++;
    }

    stats.runs++;
    stats.steps += r.steps;
    stats.matesCount[chosen.length]++;
    const rk = combo.mode + ':' + route + (joined ? '+' : '-');
    stats.routes[rk] = (stats.routes[rk] || 0) + 1;
    if (joined) stats.joined++;
    else stats.retired++;
    if (opts.freeze) stats.freeze++;
    for (const k of Object.keys(r.detours)) stats.detours[k] += r.detours[k];
    if (opts.beforeStep) stats.badAction++;

    if (i % EVERY_REPLAY === 0) {
      const again = playThrough(Dopa, { seed, mode: combo.mode, kind: combo.kind, policy: combo.policy, teammates: json(chosen), back: true, reroll: true });
      assert.equal(JSON.stringify(again.state), JSON.stringify(r.state), 'seed ' + seed + ' の再現性');
      assert.equal(JSON.stringify(again.log), JSON.stringify(r.log));
      stats.replay++;
    }
    if (i % EVERY_RESUME === 0) {
      const cut = rand.int(0, states.length - 2);
      let s = json(states[cut]);
      for (let k = cut + 1; k < actions.length; k++) s = Dopa.engine.step(s, json(actions[k])).state;
      assert.equal(JSON.stringify(s), JSON.stringify(r.state), 'seed ' + seed + ' の ' + cut + ' 番目から続けると違う');
      stats.resume++;
    }

    if (res) add(res); // 引退した選手は保存しない
    if (i % EVERY_STORE_ROUNDTRIP === EVERY_STORE_ROUNDTRIP - 1 || i === N - 1) {
      const text = Dopa.save.serialize(store);
      const back = Dopa.save.parse(text);
      assert.equal(back.ok, true);
      assert.equal(back.dropped, 0, '往復で捨てられた選手がいる');
      assert.equal(JSON.stringify(back.store), JSON.stringify(store), '名鑑の往復');
      assert.equal(Dopa.save.serialize(back.store), text);
      assert.equal(new Set(back.store.players.map((p) => p.id)).size, back.store.players.length, '名鑑に同じ id が2人');
      assertPlain(back.store);
      // 選手1人は約1KB（企画書）。大きくなりすぎていない
      assert.ok(text.length / Math.max(1, store.players.length) < 3000, '選手1人あたりが大きい: ' + text.length / store.players.length);
      stats.maxStoreBytes = Math.max(stats.maxStoreBytes, text.length);
      store = back.store; // 起動し直して読み直したつもりで、以後は読み直した名鑑を使う
      stats.storeRoundtrip++;
    }
    if (VERBOSE && (i + 1) % 1000 === 0) log('  ' + (i + 1) + '回 ' + ((Date.now() - started) / 1000).toFixed(1) + '秒');
  }

  assert.equal(stats.runs, N);
  // 回数が多ければ、4つのルートがすべて現れ、継承も起きている
  if (N >= 600) {
    for (const m of MODES) {
      for (const route of ['high', 'university', 'workHigh', 'workUniv']) {
        const n = Object.keys(stats.routes).filter((k) => k.startsWith(m + ':' + route)).reduce((a, k) => a + stats.routes[k], 0);
        if (m === 'normal' || route === 'high') assert.ok(n > 0, m + ' で ' + route + ' が出ない: ' + JSON.stringify(stats.routes));
      }
    }
    assert.ok(stats.inherited > 0, '継承が1回も起きなかった');
    // M6：4つの選択、社会人の自動の入団・引退が通り、入団・引退の両方がある。拒否してからの入団がある。入団時の伸びの半減・上限がある
    for (const [k, n] of Object.entries(stats.choices)) assert.ok(n > 0, k + ' が1回も通らなかった: ' + JSON.stringify(stats.choices));
    assert.ok(stats.joined > 0 && stats.retired > 0, '入団 ' + stats.joined + '・引退 ' + stats.retired);
    assert.ok(stats.refusedThenJoined > 0, '指名を拒否してからあとで入団した例がない');
    assert.ok(stats.bonusHalved > 0 && stats.bonusCapped > 0, '入団時の伸びの半減・上限の例: ' + stats.bonusHalved + '・' + stats.bonusCapped);
    assert.ok(stats.refusedMates > 0, '指名を拒否した経歴の選手をチームメイトにした例がない');
    for (let k = 0; k < 6; k++) assert.ok(stats.ranks[k] > 0, (k + 1) + '位指名で入団した例がない: ' + JSON.stringify(stats.ranks));
    assert.ok(stats.overLimit > 0 && stats.maxStoreCount > C.save.maxPlayers, '名鑑が上限（' + C.save.maxPlayers + '人）を超えた例がない');
    assert.ok(stats.mates.easy > 0 && stats.mates.veryEasy > 0 && stats.mates.normal > 0, '接待・超接待・通常の選手をチームメイトにした例: ' + JSON.stringify(stats.mates));
    assert.ok(stats.matesCount[3] > 0 && stats.matesCount[0] > 0, 'チームメイト 0 人と 3 人の例');
    // M9：立場の3つ（小学でも）、ベンチ入りの大会、ベンチ入りだけで出た段階、3年目・4年目の続ける、段階の途中の入団、最長スピンは17（高卒社会人）か18
    for (const k of ['regular', 'bench', 'out']) assert.ok(stats.roleYears[k] > 0 && stats.elementaryRoles[k] > 0, '立場 ' + k + ' が通っていない（小学を含む）: ' + JSON.stringify(stats.elementaryRoles));
    assert.ok(stats.benchTournaments > 0 && stats.benchOnlyStages > 0, 'ベンチ入りで出た大会 ' + stats.benchTournaments + '・ベンチ入りだけで出た段階 ' + stats.benchOnlyStages);
    assert.ok(stats.continues[3] > 0 && stats.continues[4] > 0, '高卒社会人の続けるが 3・4 年目とも通っていない: ' + JSON.stringify(stats.continues));
    assert.ok(stats.midJoin > 0 && stats.yearEndReleaseKept > 0, '段階の途中の入団 ' + stats.midJoin + '・戦力外の判定で残った ' + stats.yearEndReleaseKept);
    assert.ok(stats.maxSpins <= C.timeline.maxSpins);
    const n = (re) => Object.keys(stats.endings).filter((k) => re.test(k)).reduce((a, k) => a + stats.endings[k], 0);
    assert.ok(n(/^released:/) > 0 && n(/^quit:workHigh/) > 0 && n(/^lastDraft:/) > 0 && n(/^joined:workHigh/) > 0, '新しい終わり方: ' + JSON.stringify(stats.endings));
    // M9：回数が十分（3000回以上）なら、終わり方がすべて通っている（戦力外の各年、3・4年目のやめる、5年目の指名漏れ、21〜23歳の入団）
    if (N >= 3000) {
      const missing = ALL_ENDINGS.filter((k) => !(k in stats.endings));
      assert.deepEqual(missing, [], '通らなかった終わり方: ' + JSON.stringify(missing) + ' / ' + JSON.stringify(stats.endings));
    }
    for (const k of Object.keys(stats.endings)) assert.ok(ALL_ENDINGS.includes(k), '知らない終わり方 ' + k);
    // M8：戻る行動をはさんだ回が、どの形でも通っている
    // M16（Q1）：引き直しの上限は null（上限なし）が既定。上限なしでは「使い切って BAD_PHASE」の検査（rerollLimit）は起きない（0 であること）。
    // 上限が数のときの検査は m14-t1402.test.js が M15 の値の config で行う
    for (const [k, n] of Object.entries(stats.detours)) {
      if (k === 'rerollLimit' && C.player.reroll.max === null) assert.equal(n, 0, '上限なしなのに引き直しが使い切りになった');
      else assert.ok(n > 0, '戻る検査の ' + k + ' が1回も通らなかった: ' + JSON.stringify(stats.detours));
    }
  }
  const sec = (Date.now() - started) / 1000;
  log('通しプレイ ' + N + '回 ' + sec.toFixed(1) + '秒 / 総step ' + stats.steps + ' / 例外 0');
  log('  ルート ' + JSON.stringify(stats.routes));
  log('  チームメイト人数 ' + JSON.stringify(stats.matesCount) + ' / モード別 ' + JSON.stringify(stats.mates) + ' / 継承 ' + stats.inherited + '');
  log('  再現性 ' + stats.replay + ' / 途中から続ける ' + stats.resume + ' / 凍結 ' + stats.freeze + ' / 正しくない行動 ' + stats.badAction + ' / 名鑑の往復 ' + stats.storeRoundtrip + ' / 上限超え ' + stats.overLimit + ' / 名鑑の最大 ' + stats.maxStoreBytes + ' バイト');
  log('  戻る ' + JSON.stringify(stats.detours));
  log('  終わり方 ' + JSON.stringify(stats.endings));
  log('  立場の年数 ' + JSON.stringify(stats.roleYears) + '（小学 ' + JSON.stringify(stats.elementaryRoles) + '）/ ベンチ入りの大会 ' + stats.benchTournaments + ' / ベンチ入りだけの段階 ' + stats.benchOnlyStages + ' / 続ける ' + JSON.stringify(stats.continues) + ' / 段階の途中の入団 ' + stats.midJoin + ' / 最長スピン ' + stats.maxSpins);
  log('  入団 ' + stats.joined + ' / 引退 ' + stats.retired + ' / 選手 id の重なり ' + stats.idCollisions);
  log('  選択 ' + JSON.stringify(stats.choices) + ' / 拒否してから入団 ' + stats.refusedThenJoined + ' / 入団の順位 ' + JSON.stringify(stats.ranks) + ' / 半減 ' + stats.bonusHalved + ' / 上限 ' + stats.bonusCapped);
});

// plain 判定は helpers の assertPlain を使う
function assertPlain(v) {
  require('./helpers.js').assertPlain(v, 'store');
}

test('保存データを壊して読ませても、parse は例外を投げず、読めたものだけを返す（多数回）', () => {
  const rand = makeRand(777);
  const players = [];
  for (let i = 0; players.length < 12; i++) {
    assert.ok(i < 600, '入団する選手が見つからない');
    const combo = COMBOS[i % COMBOS.length];
    const res = playThrough(Dopa, { seed: SEED0 + 500000 + i, mode: combo.mode, kind: combo.kind, policy: combo.policy }).state.result;
    if (res) players.push(res); // 引退した回は保存されないので使わない
  }
  const good = Dopa.save.serialize({ v: C.save.storeVersion, players });
  const rounds = Math.max(200, Math.min(2000, N));
  let ok = 0;
  let failed = 0;
  for (let i = 0; i < rounds; i++) {
    let text = good;
    const how = i % 6;
    if (how === 0) text = good.slice(0, rand.int(0, good.length - 1)); // 途中で切れた
    else if (how === 1) { // 1文字を壊す
      const at = rand.int(0, good.length - 1);
      text = good.slice(0, at) + String.fromCharCode(rand.int(32, 126)) + good.slice(at + 1);
    } else if (how === 2) { // 選手の1つのフィールドを消す・型を変える
      const o = JSON.parse(good);
      const p = o.players[rand.int(0, o.players.length - 1)];
      const keys = Object.keys(p);
      const k = keys[rand.int(0, keys.length - 1)];
      if (rand.next() < 0.5) delete p[k];
      else p[k] = [null, 'x', -1, {}, [], NaN][rand.int(0, 5)];
      text = JSON.stringify(o);
    } else if (how === 3) text = JSON.stringify({ v: rand.int(0, 5), players: rand.next() < 0.5 ? players : 'x' });
    else if (how === 4) text = [null, 'null', '[]', '{}', '5', '"x"', '', 'undefined', '{"v":1}'][rand.int(0, 8)];
    else { // 選手をまるごと重ねる
      text = JSON.stringify({ v: C.save.storeVersion, players: players.concat(players.slice(0, rand.int(0, 5))) });
    }
    let r;
    assert.doesNotThrow(() => { r = Dopa.save.parse(text); }, 'parse が例外: ' + String(text).slice(0, 60));
    assert.equal(typeof r.ok, 'boolean');
    assert.ok(Array.isArray(r.store.players));
    assert.ok(Number.isInteger(r.dropped) && r.dropped >= 0);
    if (r.ok) {
      ok++;
      assert.equal(r.error, null);
      assert.equal(new Set(r.store.players.map((p) => p.id)).size, r.store.players.length);
      // 読めた分は、もう一度書いて読んでも同じ
      const again = Dopa.save.parse(Dopa.save.serialize(r.store));
      assert.equal(again.ok, true);
      assert.equal(again.dropped, 0);
      assert.equal(JSON.stringify(again.store), JSON.stringify(r.store));
      // 読めた選手は、チームメイトとして評価できる（例外にならず有限の数）
      for (const p of r.store.players.slice(0, 3)) {
        const ev = Dopa.engine.teammateEval(p);
        assert.ok(Number.isFinite(ev.score) && Number.isFinite(ev.bonus));
      }
    } else {
      failed++;
      assert.ok(['json', 'shape', 'version', 'empty'].includes(r.error), 'error: ' + r.error);
      assert.equal(r.store.players.length, 0);
    }
  }
  assert.ok(ok > 0 && failed > 0, '読めた例 ' + ok + '、読めなかった例 ' + failed);
});
