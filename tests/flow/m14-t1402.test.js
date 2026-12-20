'use strict';
// T-1402（M14 の X1〜X3 のエンジンの検証）。dev-engine の単体テスト（tests/engine/m14-t1401.test.js）とは別に、
// 操作の道筋に頼らない言い方で確かめる。企画書「改善の反映（M14）」X1〜X3 と PO の変更（戻っても回数は3に戻らず、番号は進まない）に合わせる
// M16（T-1602、Q1）：引き直しの回数の上限は null（上限なし）が既定。「3回まで」の決まりは、M15 の値の config（helpers.js の m15Config）を
// step に渡して確かめる（上限が数のときの決まりを残す）。上限なしの既定の config では、何十回でも引けて pending は null・canReroll true
//   - 引き直しの回数と番号を、テスト側の小さな模型（操作の列から数える）で追い、エンジンの state と合う
//   - 道筋によらない：同じシード・モード・名前・守備位置・番号 k の選手は、引き直し・戻る・作り直しをどの順にしても同じ
//   - どの局面でも reroll は抽選の結果（teammates）以外では BAD_PHASE で、state は変わらない
//   - 確率は変わらない：番号 0〜3 のそれぞれで、天才型の割合と初期の総合の平均が同じ（大数）
//   - 100人の名鑑：isFull・replacePlayer を、保存・読み込みの往復を含めて確かめる
//   - 通しプレイに引き直しを混ぜる操作は helpers.js の rerollDetour（mass.test.js・playthrough.test.js が使う）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, makeRand, playThrough, assertState, json, m15Config, rerollDetour } = require('./helpers.js');

const Dopa = loadEngine();
const E = Dopa.engine;
const C = Dopa.config;
const M15 = m15Config(Dopa);
const MAX = M15.player.reroll.max; // 3（M15 の値。上限が数の config で確かめる）
assert.equal(MAX, 3);
assert.equal(C.player.reroll.max, null, 'M16 の既定は上限なし');
const CAPS = { normal: 100, easy: 100, veryEasy: 100 };
const code = (fn) => {
  try { fn(); } catch (e) { return e.code || 'NOCODE:' + e.message; }
  return null;
};
const POSITIONS = Object.keys(C.player.positions);

// 基準になる選手：まっすぐ（chooseMode → createPlayer → reroll を k 回）進めた state。道筋によらない比べの正解にする
function canonical(seed, mode, name, position, k, cfg) {
  let s = E.newGame({ seed, now: 1 }, cfg).state;
  s = E.step(s, { type: 'chooseMode', mode }, cfg).state;
  s = E.step(s, { type: 'createPlayer', name, position }, cfg).state;
  for (let i = 0; i < k; i++) s = E.step(s, { type: 'reroll' }, cfg).state;
  return s;
}

test('引き直し（上限が数の config＝M15 の値）：3回まで。4回目は BAD_PHASE で state は変わらない。残りの回数は 3 → 2 → 1 → 0', () => {
  let s = canonical(11, 'normal', 'ドパ', 'short', 0, M15);
  for (let i = 0; i < MAX; i++) {
    assert.equal(s.pending.rerollsLeft, MAX - i);
    assert.equal(s.pending.rerollsMax, MAX);
    assert.equal(s.pending.rerolls, i);
    assert.equal(s.pending.canReroll, true);
    s = E.step(s, { type: 'reroll' }, M15).state;
  }
  assert.equal(s.pending.rerollsLeft, 0);
  assert.equal(s.pending.rerolls, MAX);
  assert.equal(s.pending.canReroll, false);
  const before = JSON.stringify(s);
  assert.equal(code(() => E.step(s, { type: 'reroll' }, M15)), 'BAD_PHASE');
  assert.equal(JSON.stringify(s), before);
  // 4回目に失敗しても、戻る・チームメイト選択はふつうに使える
  assert.equal(E.step(s, { type: 'back' }, M15).state.phase, 'create');
  assert.equal(E.step(s, { type: 'chooseTeammates', teammates: [] }, M15).state.phase, 'spin');
});

test('引き直し（M16 の既定＝上限なし）：何十回でも引ける。pending は rerollsMax・rerollsLeft が null、canReroll が true。left は null。同じ回数なら同じ選手', () => {
  let s = canonical(11, 'normal', 'ドパ', 'short', 0);
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    assert.equal(s.pending.rerollsMax, null);
    assert.equal(s.pending.rerollsLeft, null);
    assert.equal(s.pending.rerolls, i);
    assert.equal(s.pending.canReroll, true);
    const before = JSON.stringify(s);
    const r = E.step(s, { type: 'reroll' });
    assert.equal(JSON.stringify(s), before);
    assert.equal(JSON.stringify(r.events[0]), JSON.stringify({ type: 'playerRerolled', reroll: i + 1, left: null, draw: i + 1 }));
    seen.add(JSON.stringify(r.state.player.stats));
    s = r.state;
    assertState(Dopa, s, CAPS);
  }
  assert.equal(s.setup.rerolls, 60);
  assert.ok(seen.size > 55, '引き直すたびに別の選手になる: ' + seen.size);
  // 上限なしでも戻る・チームメイト選択は使え、戻っても回数は戻らない
  const back = E.step(s, { type: 'back' }).state;
  assert.equal(back.phase, 'create');
  assert.equal(back.setup.rerolls, 60);
  assert.equal(E.step(s, { type: 'chooseTeammates', teammates: [] }).state.phase, 'spin');
  // 同じシード・同じ回数なら、最後の state まで同じ
  assert.equal(JSON.stringify(canonical(11, 'normal', 'ドパ', 'short', 60)), JSON.stringify(s));
});

test('引き直し：抽選の結果以外のすべての局面で BAD_PHASE（state は変わらない）。チームメイトを選んだあとはもう引き直せない', () => {
  for (const policy of ['smart', 'random']) {
    let s = E.newGame({ seed: 21, now: 1 }).state;
    const seen = new Set();
    for (let i = 0; i < 400; i++) {
      if (s.phase !== 'teammates') {
        seen.add(s.phase);
        const before = JSON.stringify(s);
        assert.equal(code(() => E.step(s, { type: 'reroll' })), 'BAD_PHASE', s.phase + ' で reroll');
        assert.equal(JSON.stringify(s), before);
      }
      if (s.phase === 'result') break;
      s = E.step(s, Dopa.sim.autoAction(s, { policy, mode: 'normal', position: 'short', name: 'ドパ' })).state;
    }
    for (const ph of ['mode', 'create', 'spin', 'tournament', 'school', 'draft', 'draftChoice', 'result']) {
      if (policy === 'smart' && ph === 'draftChoice' && !seen.has(ph)) continue; // 入団・指名漏れの流れによって通らないことがある
      assert.ok(seen.has(ph) || ph === 'draftChoice', ph + ' を通った');
    }
  }
});

for (const [label, cfg] of [['上限なし（M16 の既定）', undefined], ['上限が数（M15 の値。3回まで）', M15]]) test('引き直し：操作をでたらめに並べても、回数・番号は操作の列から数えた模型と合い、選手は道筋によらず同じ（戻る・作り直し・モードの選び直しを含む）：' + label, () => {
  const rand = makeRand(1402);
  const limit = cfg ? cfg.player.reroll.max : null; // null は上限なし
  const left = (used) => (limit === null ? null : Math.max(0, limit - used));
  const STEP = (st, a) => E.step(st, a, cfg);
  let rerollsTotal = 0;
  let backs = 0;
  let recreated = 0;
  const modes = Object.keys(C.modes);
  for (let n = 0; n < 150; n++) {
    const seed = 5000 + n;
    let mode = rand.pick(modes);
    let name = 'ドパ' + (n % 7);
    let position = rand.pick(POSITIONS);
    let s = E.newGame({ seed, now: 1 }, cfg).state;
    // 模型：draws・rerolls は reroll が通ったときだけ +1。戻る・作り直し・モードの選び直しでは変わらない
    let draws = 0;
    let rerolls = 0;
    let phase = 'mode';
    for (let step = 0; step < 40; step++) {
      const before = JSON.stringify(s);
      assert.equal(s.phase, phase);
      assert.equal(s.setup.draws, draws, 'setup.draws（' + phase + '）');
      assert.equal(s.setup.rerolls, rerolls, 'setup.rerolls（' + phase + '）');
      assertState(Dopa, s, CAPS, cfg);
      if (phase === 'mode') {
        mode = rand.pick(modes);
        s = STEP(s, { type: 'chooseMode', mode }).state;
        phase = 'create';
      } else if (phase === 'create') {
        if (rand.int(0, 2) === 0) { name = 'ドパ' + rand.int(0, 6); position = rand.pick(POSITIONS); }
        if (rand.int(0, 4) === 0) {
          s = STEP(s, { type: 'back' }).state;
          phase = 'mode';
          backs++;
        } else {
          s = STEP(s, { type: 'createPlayer', name, position }).state;
          phase = 'teammates';
          // 抽選の結果：番号 draws の選手は、道筋によらず同じ（まっすぐ進めた基準と同じ）。残りの回数は 上限 − rerolls（上限なしは null）
          assert.equal(s.pending.rerollsLeft, left(rerolls), '作り直した直後の残りの回数（上限が数なら最初の数に戻らない）');
          assert.equal(s.pending.rerolls, rerolls, '作り直した直後の使った回数');
          assert.equal(s.pending.canReroll, limit === null || rerolls < limit);
          const ref = canonical(seed, mode, name, position, 0, cfg);
          // 基準は番号 0 の選手。番号 draws の選手は、基準から draws 回引き直した選手と同じ
          let want = ref;
          for (let i = 0; i < draws; i++) want = STEP(want, { type: 'reroll' }).state;
          assert.equal(JSON.stringify(s.player), JSON.stringify(want.player), '番号 ' + draws + ' の選手は道筋によらず同じ');
          assert.equal(JSON.stringify(s.rng), JSON.stringify(want.rng));
          recreated += draws > 0 ? 1 : 0;
        }
      } else {
        const pick = rand.int(0, 5);
        if (pick <= 2 && (limit === null || rerolls < limit)) {
          s = STEP(s, { type: 'reroll' }).state;
          draws++;
          rerolls++;
          rerollsTotal++;
        } else if (pick <= 2) {
          // 上限（数のとき）のあとの reroll は通らない（戻ってやり直しても、回数は最初の数に戻らない）
          assert.equal(code(() => STEP(s, { type: 'reroll' })), 'BAD_PHASE');
          assert.equal(JSON.stringify(s), before);
        } else if (pick === 3 || pick === 4) {
          s = STEP(s, { type: 'back' }).state;
          phase = 'create';
          backs++;
        } else {
          break; // チームメイトを選んで始める（以降は通しプレイの検査）
        }
        continue;
      }
    }
    assertState(Dopa, s, CAPS, cfg);
  }
  assert.ok(rerollsTotal > 100 && backs > 50 && recreated > 20, '操作が足りない: ' + [rerollsTotal, backs, recreated]);
});

test('引き直し：どの回数で止めても最後まで遊べ、同じ操作の列なら最後の state まで同じ。引き直さなければ今までと同じ並び', () => {
  for (let seed = 800; seed < 830; seed++) {
    const mode = ['normal', 'easy', 'veryEasy'][seed % 3];
    // M16：上限なしなので、3回より多く引き直した選手でも最後まで遊べる（10回・25回）
    for (const k of [0, 1, 2, 3, 10, 25]) {
      const run = () => {
        let s = canonical(seed, mode, 'ドパ', 'pitcher', k);
        for (let i = 0; i < 500 && s.phase !== 'result'; i++) s = E.step(s, Dopa.sim.autoAction(s, { policy: 'smart', mode, position: 'pitcher' })).state;
        return s;
      };
      const a = run();
      assert.equal(a.phase, 'result');
      assert.equal(a.setup.draws, k);
      assert.equal(a.setup.rerolls, k);
      assert.equal(JSON.stringify(run()), JSON.stringify(a), 'seed ' + seed + ' ' + k + '回');
      assertState(Dopa, a, CAPS);
    }
  }
});

test('引き直し：確率は変わらない。番号 0〜3・10 のそれぞれで、天才型の割合と初期の総合の平均が同じ（大数）。番号が違えば選手は違う', () => {
  const N = 3000;
  const KS = [0, 1, 2, 3, 10]; // M16：上限なしなので 10 回目も同じ確率（番号 k ＝ k 回引き直した選手）
  const rows = [];
  for (const k of KS) rows.push({ genius: 0, sum: 0, sumSq: 0 });
  let identical = 0;
  for (let seed = 1; seed <= N; seed++) {
    const base = canonical(seed, 'normal', 'ドパ', seed % 2 ? 'short' : 'pitcher', 0);
    let s = base;
    const seen = [];
    for (let k = 0; k <= 10; k++) {
      if (k > 0) s = E.step(s, { type: 'reroll' }).state;
      const i = KS.indexOf(k);
      if (i < 0) continue;
      const ov = Dopa.view.overall(s.player.stats);
      rows[i].genius += s.player.genius ? 1 : 0;
      rows[i].sum += ov;
      rows[i].sumSq += ov * ov;
      seen.push(JSON.stringify(s.player.stats));
    }
    if (new Set(seen).size < seen.length) identical++;
  }
  const p0 = rows[0].genius / N;
  const m0 = rows[0].sum / N;
  const sd0 = Math.sqrt(rows[0].sumSq / N - m0 * m0);
  assert.ok(p0 > 0.005 && p0 < 0.5, '天才型の割合 ' + p0);
  for (let i = 1; i < KS.length; i++) {
    const k = KS[i];
    const pk = rows[i].genius / N;
    const se = Math.sqrt((p0 * (1 - p0) * 2) / N);
    assert.ok(Math.abs(pk - p0) < 5 * se + 0.002, '天才型の割合 番号0 ' + p0.toFixed(4) + ' 番号' + k + ' ' + pk.toFixed(4));
    const mk = rows[i].sum / N;
    assert.ok(Math.abs(mk - m0) < (5 * Math.SQRT2 * sd0) / Math.sqrt(N), '初期の総合の平均 番号0 ' + m0.toFixed(2) + ' 番号' + k + ' ' + mk.toFixed(2));
  }
  assert.ok(identical < N * 0.01, '番号が違うのに同じ選手になる割合が高い: ' + identical);
});

test('名鑑100人：isFull は100人で true・99人で false。replacePlayer は人数を変えず、消した選手を返し、保存と読み込みの往復でも壊れない', () => {
  const players = Dopa.fixtures.samplePlayers(5, C.save.maxPlayers);
  assert.equal(players.length, 100);
  let store = Dopa.save.emptyStore();
  for (const p of players.slice(0, 99)) store = Dopa.save.addPlayer(store, p).store;
  assert.equal(Dopa.save.isFull(store), false);
  assert.equal(store.players.length, 99);
  const hundred = Dopa.save.addPlayer(store, players[99]);
  assert.equal(hundred.overLimit, false, '100人目までは上限内');
  store = hundred.store;
  assert.equal(Dopa.save.isFull(store), true);
  // 入団した選手を入れ替えて保存する（企画書 X2）
  let joined = null;
  for (let seed = 3; !joined && seed < 40; seed++) {
    const st = playThrough(Dopa, { seed, mode: 'normal', kind: 'any', policy: 'smart' }).state;
    // 名鑑の見本の選手と id が重ならない選手を選ぶ（M15 で候補が変わり、seed によっては id が偶然重なる）
    if (st.result && !store.players.some((p) => p.id === st.result.id)) joined = st;
  }
  assert.ok(joined && joined.result, '入団して終わった');
  const victim = store.players[17].id;
  const before = JSON.stringify(store);
  const r = Dopa.save.replacePlayer(store, victim, joined.result);
  assert.equal(JSON.stringify(store), before, '元の Store は変わらない');
  assert.equal(r.store.players.length, 100);
  assert.equal(r.removed.id, victim);
  assert.equal(r.store.players.some((p) => p.id === victim), false);
  assert.equal(r.store.players[99].id, joined.result.id, '新しい選手は末尾');
  assert.equal(JSON.stringify(r.store.players.slice(0, 17).concat(r.store.players.slice(17, 99))), JSON.stringify(store.players.filter((p) => p.id !== victim)), 'ほかの選手と並びは変わらない');
  assert.equal(Dopa.save.isFull(r.store), true);
  // 保存と読み込みの往復
  const text = Dopa.save.serialize(r.store);
  const back = Dopa.save.parse(text);
  assert.equal(back.ok, true);
  assert.equal(back.dropped, 0);
  assert.equal(JSON.stringify(back.store), JSON.stringify(r.store));
  assert.ok(text.length < 400000, '100人の保存データの大きさ ' + text.length);
  // エラー
  assert.equal(code(() => Dopa.save.replacePlayer(store, 'no-such-id', joined.result)), 'NOT_FOUND');
  assert.equal(code(() => Dopa.save.replacePlayer(store, victim, { id: 'x' })), 'BAD_PLAYER');
  const dupe = Object.assign(json(joined.result), { id: store.players[3].id });
  assert.equal(code(() => Dopa.save.replacePlayer(store, victim, dupe)), 'BAD_PLAYER', '別の選手と同じ id');
  // 入れ替えた選手は、次の通しプレイでチームメイトに選べる
  const mate = Dopa.save.findPlayer(r.store, joined.result.id);
  assert.ok(mate);
});

test('名鑑100人のおすすめ：100人でも時間がかからない（目安 20ms。余裕を見て 100ms 以下）。0人・1人・上限どおり', () => {
  const players = Dopa.fixtures.samplePlayers(9, 100);
  const player = canonical(31, 'normal', 'ドパ', 'short', 0).player;
  assert.equal(JSON.stringify(E.recommendTeammates(player, [], 3).ids), '[]');
  assert.equal(E.recommendTeammates(player, players.slice(0, 1), 3).ids.length <= 1, true);
  E.recommendTeammates(player, players, 3); // 初回（ウォームアップ）
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const t0 = process.hrtime.bigint();
    const r = E.recommendTeammates(player, players, 3);
    best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6);
    assert.ok(r.ids.length <= C.teammates.maxCount);
    assert.equal(new Set(r.ids).size, r.ids.length);
  }
  assert.ok(best < 100, '100人のおすすめが ' + best.toFixed(1) + 'ms');
});

// 通しプレイの引き直しの操作（helpers.js の rerollDetour。mass.test.js・playthrough.test.js が上限なしで使う）を、上限が数の config でも回す。
// 上限が数なら使い切って BAD_PHASE（rerollLimit）が通り、上限なしなら使い切りは起きず、3回より多く引き直す回もある
for (const [label, cfg] of [['上限が数（M15 の値）', M15], ['上限なし（M16 の既定）', undefined]]) {
  test('引き直しの操作（rerollDetour）：' + label + '。回数・pending・BAD_PHASE・戻って作り直し', () => {
    const rand = makeRand(7777);
    const detours = { rerolls: 0, rerollRuns: 0, rerollBack: 0, rerollLimit: 0 };
    let maxRuns = 0;
    for (let seed = 1; seed <= 250; seed++) {
      const mode = ['normal', 'easy', 'veryEasy'][seed % 3];
      const position = POSITIONS[seed % POSITIONS.length];
      let s = E.newGame({ seed, now: 1 }, cfg).state;
      s = E.step(s, { type: 'chooseMode', mode }, cfg).state;
      const create = { type: 'createPlayer', name: 'ドパ', position };
      s = E.step(s, create, cfg).state;
      const before = detours.rerolls;
      const out = rerollDetour(Dopa, s, rand, { doneWith: { create }, detours, caps: CAPS, back: true, out: { events: null }, config: cfg });
      assertState(Dopa, out, CAPS, cfg);
      maxRuns = Math.max(maxRuns, detours.rerolls - before);
    }
    assert.ok(detours.rerollRuns > 100 && detours.rerolls > 150 && detours.rerollBack > 20, JSON.stringify(detours));
    if (cfg) assert.ok(detours.rerollLimit > 20 && maxRuns <= MAX, '上限が数なら使い切りが通り、上限を超えない: ' + JSON.stringify(detours) + ' ' + maxRuns);
    else assert.ok(detours.rerollLimit === 0 && maxRuns > MAX, '上限なしでは使い切りが起きず、3回より多く引く回がある: ' + JSON.stringify(detours) + ' ' + maxRuns);
  });
}
