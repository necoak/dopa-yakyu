'use strict';
// T-1404（M14「X5 能力突破」の仕組みの検証。T-1403）の通しプレイと規則の検査。企画書「改善の反映（M14）」X5・「能力値システム」のランク、
// docs/api.md 18.3〜18.6、D-149・D-151・D-152 (3)・D-156。突破の判定そのものは helpers.js の assertBreakthrough（通しプレイの
// 大会の step ごと：企画書の値から別に計算して照らし、突破を切った config と乱数・能力・イベントが同じことも確かめる）。
//   1. 能力を壁・上限の近くに置いた通しプレイ（opts.mutate）：通常は突破が起き、接待・超接待・ベンチ入り・段が低い大会では起きない。
//      突破した能力は120まで伸び、ほかは壁で止まる。入団した選手は100を超えれば v: 2、ほかは v: 1。例外0
//   2. 乱数：突破の有無で、同じ入力から同じ乱数の状態になる（assertBreakthrough）。同じシードは同じ結果
//   3. 能力ごとの上限（statCapOf）、スロットの伸びが120で止まる、80以上は半分のまま、伸びしろ無限は半分にならない
//   4. 保存：v: 1 は 0〜100、v: 2 は 0〜120。両方が混ざった Store の往復。100を超えた選手だけ v: 2 で書く。前の版の形（v: 1）は今までどおり
//   5. SS：ランクの表（切り捨てて101以上）、チームメイトの評価と成長ボーナス、球速の表示（170km/h）、伸びの上限の札
//
// 回数：DOPA_FLOW_N（既定 300）、最初のシード：DOPA_FLOW_SEED（既定 1400000）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, playThrough, makeRand, json, m15Config } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const N = Math.max(1, parseInt(process.env.DOPA_FLOW_N, 10) || 300);
const SEED0 = Number.isInteger(parseInt(process.env.DOPA_FLOW_SEED, 10)) ? parseInt(process.env.DOPA_FLOW_SEED, 10) : 1400000;
const MODES = ['normal', 'easy', 'veryEasy'];
// 企画書の値（config を読まない）。壁はモードの上限（T-1405 で接待・超接待も100になるので、config のモードの上限を読む）
const WALL = (mode) => C.modes[mode].statCap;
const CAP = 120;
const code = (fn) => { try { fn(); } catch (e) { return e.code || 'NOCODE:' + e.message; } return null; };

// 能力を壁・上限の近くに置く（通常モードの能力の突破・上限、接待・超接待の壁）。減らさない
function lift(state, rand) {
  if (!state.player || !state.career || (state.phase !== 'spin' && state.phase !== 'tournament')) return state;
  if (rand.int(0, 2) !== 0) return state;
  const keys = C.player.stats[state.player.kind];
  const wall = WALL(state.mode);
  const n = rand.int(1, 3);
  for (let i = 0; i < n; i++) {
    const k = rand.pick(keys);
    const broken = state.player.breakthroughs.includes(k);
    const v = broken ? rand.pick([119.9, 118, 120, 105]) : rand.pick([wall, wall, wall - 0.1, wall - 3]);
    state.player.stats[k] = Math.max(state.player.stats[k], v);
  }
  return state;
}

test('能力を壁の近くに置いた通しプレイ：通常だけ・レギュラーだけ・段が境目以上だけで突破が起き、120まで伸びる。例外0、v: 1／2、能力の範囲', () => {
  const st = {
    runs: { normal: 0, easy: 0, veryEasy: 0 }, broke: 0, brokeStats: 0, multi: 0,
    noBreak: { nonNormal: 0, bench: 0, lowTier: 0 }, breakTierMin: 9, stagesBroke: {},
    results: { v1: 0, v2: 0, v2normalOnly: true }, above100: 0, at120: 0, twoYears: 0,
  };
  for (let i = 0; i < N * 3; i++) {
    const seed = SEED0 + i;
    const mode = MODES[i % 3];
    st.runs[mode]++;
    let prevStats = null;
    const r = playThrough(Dopa, {
      seed, mode, kind: i % 2 ? 'pitcher' : 'batter', policy: i % 3 === 0 ? 'random' : 'smart',
      back: i % 4 === 0, reroll: i % 5 === 0, freeze: i % 7 === 0,
      mutate: lift,
      onStep: (state, action, events) => {
        const t = events.find((e) => e.type === 'tournament');
        if (t) {
          const br = events.find((e) => e.type === 'breakthrough');
          const wall = WALL(mode);
          const hit = C.player.stats[state.player.kind].some((k) => state.player.stats[k] >= wall && !state.player.breakthroughs.includes(k));
          if (br) {
            st.broke++;
            st.brokeStats += br.stats.length;
            if (br.stats.length > 1) st.multi++;
            assert.equal(mode, 'normal', '接待・超接待で突破した');
            assert.equal(t.role, 'regular', 'ベンチ入りで突破した');
            st.breakTierMin = Math.min(st.breakTierMin, t.tier);
            st.stagesBroke[t.stage] = (st.stagesBroke[t.stage] || 0) + 1;
          } else if (hit) {
            if (mode !== 'normal') st.noBreak.nonNormal++;
            else if (t.role === 'bench') st.noBreak.bench++;
            else if (t.tier < C.breakthrough.minTier[t.stage]) st.noBreak.lowTier++;
            else assert.fail('壁に届いたのに突破しない（通常・レギュラー・段' + t.tier + '）seed ' + seed);
          }
        }
        if (state.player) {
          if (prevStats) {
            // 能力は減らない（突破の有無によらず）
            for (const k of Object.keys(prevStats)) assert.ok(state.player.stats[k] >= prevStats[k] - 1e-9 || state.phase === 'create' || state.phase === 'teammates', k + ' が減った');
          }
          prevStats = Object.assign({}, state.player.stats);
          for (const k of Object.keys(state.player.stats)) {
            if (state.player.stats[k] > WALL(mode)) { st.above100++; assert.ok(state.player.breakthroughs.includes(k), '突破していない能力が壁を超えた: ' + k); }
            if (state.player.stats[k] === CAP) st.at120++;
          }
        }
      },
    });
    assert.equal(r.state.phase, 'result');
    const res = r.state.result;
    if (res) {
      const over = res.overall > 100 || Object.keys(res.stats).some((k) => res.stats[k] > 100);
      assert.equal(res.v, over ? 2 : 1, 'SavedPlayer.v seed ' + seed);
      if (res.v === 2) { st.results.v2++; if (mode !== 'normal') st.results.v2normalOnly = false; } else st.results.v1++;
      // 往復：v: 2 の選手も、書いて読んで同じ（assertResult でも確かめている）。能力は120まで
      assert.ok(Object.keys(res.stats).every((k) => res.stats[k] <= (res.v === 2 ? CAP : 100)), 'SavedPlayer の能力の範囲');
    }
  }
  console.log('  突破 ' + JSON.stringify({ runs: st.runs, broke: st.broke, stats: st.brokeStats, multi: st.multi, minTier: st.breakTierMin, stages: st.stagesBroke, noBreak: st.noBreak, results: st.results, above100: st.above100, at120: st.at120 }));
  assert.ok(st.broke > N / 3, '突破が起きた例が少ない: ' + st.broke);
  assert.ok(st.multi > 0, '1年に複数の能力が突破した例がない');
  assert.ok(st.above100 > 0, '100を超えた能力がない（突破のあとに伸びていない）');
  assert.ok(st.at120 > 0, '120に届いた例がない');
  assert.ok(st.noBreak.nonNormal > 0 && st.noBreak.bench > 0 && st.noBreak.lowTier > 0, '突破しない条件の例がそろわない: ' + JSON.stringify(st.noBreak));
  assert.ok(st.breakTierMin >= Math.min(...Object.values(C.breakthrough.minTier)), '境目より低い段で突破した');
  assert.ok(st.results.v2 > 0 && st.results.v1 > 0, 'v: 1 と v: 2 の入団者がそろわない: ' + JSON.stringify(st.results));
  assert.equal(st.results.v2normalOnly, true, '接待・超接待で v: 2 の選手ができた');
  assert.ok(Object.keys(st.stagesBroke).length >= 3, '突破した段階が少ない: ' + JSON.stringify(st.stagesBroke));
});

test('同じシード・同じ操作なら、突破を含めて同じ結果（JSON）。mutate をかけても再現する', () => {
  for (let i = 0; i < Math.max(20, N / 5); i++) {
    const seed = SEED0 + 500000 + i;
    const run = () => playThrough(Dopa, { seed, mode: 'normal', kind: i % 2 ? 'pitcher' : 'batter', policy: 'smart', mutate: lift });
    const a = run();
    const b = run();
    assert.equal(JSON.stringify(a.state), JSON.stringify(b.state), 'seed ' + seed);
    assert.equal(JSON.stringify(a.log), JSON.stringify(b.log));
  }
});

// ------------------------------------------------------------------------------------------------
// 規則の単体（step・core を直接）
// ------------------------------------------------------------------------------------------------

// 大会前（phase 'tournament'、pending playTournament）の state を、シードを動かして作る。want(state) が真のものだけ。
// 自動の操作（sim.autoAction。方針は smart）で進める。from は何番目の大会前から使うか（段階・年をばらけさせる）
function tournamentState(mode, seed, want, skip) {
  let left = skip || 0;
  for (let sd = seed; sd < seed + 400; sd++) {
    let { state } = E.newGame({ seed: sd, now: 1 });
    let guard = 0;
    while (state.phase !== 'result' && guard++ < 120) {
      if (state.phase === 'tournament' && (!want || want(state))) {
        if (left-- <= 0) return { state, seed: sd };
      }
      const action = Dopa.sim.autoAction(state, { policy: 'smart', mode, position: 'short', teammates: [] });
      state = E.step(state, action).state;
    }
  }
  throw new Error('条件に合う大会前の state がない');
}

test('突破の決まりを step で直接：壁に届いた能力だけ、能力の並び順にすべて、一度だけ。接待・超接待・ベンチ入り・低い段では起きない', () => {
  const tried = { rows: 0, broke: 0, none: 0, byTier: {} };
  for (let k = 0; k < 24; k++) {
    for (const mode of MODES) {
      const { state } = tournamentState(mode, 2000 + k * 7, (s) => s.pending.role === 'regular', k % 9);
      const keys = C.player.stats[state.player.kind];
      const wall = WALL(mode);
      // 能力ごとに、壁ちょうど・壁の少し下（大会の伸びで届くかもしれない）・低い、を混ぜて置く。段がばらけるよう、乱数の列も替える
      for (let v = 0; v < 10; v++) {
        const t = json(state);
        t.rng = Dopa.core.rng.create(k * 1000 + v + 1);
        t.player.stats = {};
        keys.forEach((key, idx) => { t.player.stats[key] = [wall, wall, wall - 0.01, wall, 40, wall][idx % 6]; });
        const r = E.step(t, { type: 'playTournament' });
        const ev = r.events.find((e) => e.type === 'tournament');
        const br = r.events.find((e) => e.type === 'breakthrough');
        tried.rows++;
        const key0 = mode + ':' + ev.tier;
        tried.byTier[key0] = (tried.byTier[key0] || 0) + 1;
        const expectBreak = mode === 'normal' && ev.tier >= C.breakthrough.minTier[ev.stage];
        const atWall = keys.filter((key) => r.state.player.stats[key] >= wall);
        if (expectBreak && atWall.length) {
          assert.ok(br, mode + ' 段' + ev.tier + ' で壁に届いた能力があるのに突破しない');
          assert.equal(JSON.stringify(br.stats), JSON.stringify(atWall), '壁に届いた能力すべて、能力の並び順');
          assert.equal(JSON.stringify(r.state.player.breakthroughs), JSON.stringify(atWall));
          for (const key of atWall) assert.equal(r.state.player.stats[key], wall, '突破の年は壁ちょうど（その年は120まで伸びない）');
          assert.ok(keys.some((key) => !atWall.includes(key)), '壁に届かない能力は突破しない');
          tried.broke++;
        } else {
          assert.ok(!br, mode + ' 段' + ev.tier + ' で突破した');
          assert.equal(r.state.player.breakthroughs.length, 0);
          for (const key of keys) assert.ok(r.state.player.stats[key] <= wall + 1e-9, key + ' が壁を超えた');
          tried.none++;
        }
      }
    }
  }
  console.log('  突破の単体 ' + JSON.stringify(tried));
  assert.ok(tried.broke > 5 && tried.none > 10, JSON.stringify(tried));
});

test('スロットの伸び：突破した能力は120で止まり、していない能力は壁で止まる。80以上は半分、伸びしろ無限は半分にならない', () => {
  const core = Dopa.core;
  // 規則（applyGain）を直接：突破した能力の cap（statCapOf）で切る
  const player = { kind: 'batter', stats: { a: 100, b: 100 }, breakthroughs: ['a'] };
  assert.equal(E.statCapOf(player, 'a', 'normal'), CAP);
  assert.equal(E.statCapOf(player, 'b', 'normal'), 100);
  assert.equal(E.statCapOf({ breakthroughs: [] }, 'a', 'normal'), 100);
  assert.equal(E.statCapOf({}, 'a', 'normal'), 100, 'キーのない古い state は突破なし');
  assert.equal(E.statCapOf({ breakthroughs: ['a'] }, 'a', 'easy'), CAP, '突破した能力はモードによらず120（突破が起きないモードの state はそもそもできない）');
  assert.equal(E.statCapOf(player, 'b', 'easy'), WALL('easy'));
  assert.equal(E.statCapOf(player, 'b', 'veryEasy'), WALL('veryEasy'));
  // 80以上は半分（80ちょうども）、突破後の100超も半分、伸びしろ無限は半分にしない
  const ap = (before, amount, cap, limitless) => core.slot.applyGain(before, amount, { mode: 'normal', limitless: !!limitless, cap }, C);
  let r = ap(100, 4, CAP);
  assert.equal(r.gain, 2, '100超でも80以上は半分');
  assert.equal(r.after, 102);
  assert.equal(r.halved, true);
  r = ap(100, 4, CAP, true);
  assert.equal(r.gain, 4, '伸びしろ無限は半分にしない');
  r = ap(119, 6, CAP, true);
  assert.equal(r.after, CAP, '120で切る');
  assert.equal(r.gain, 1);
  assert.equal(r.capped, true);
  r = ap(119.5, 2, CAP);
  assert.equal(r.after, CAP);
  assert.equal(r.capped, true);
  r = ap(100, 4, 100);
  assert.equal(r.after, 100, '壁で止まる');
  assert.equal(r.capped, true);
  r = ap(79.9, 4, CAP);
  assert.ok(Math.abs(r.gain - 4) < 1e-9, '80未満は半分にしない');
  r = ap(80, 4, CAP);
  assert.equal(r.gain, 2, '80ちょうども半分');
  // 省くとモードの上限（今までと同じ）
  assert.equal(core.slot.applyGain(99, 5, { mode: 'normal', limitless: true }, C).after, 100);
  assert.equal(core.slot.applyGain(99, 5, { mode: 'normal', limitless: true, cap: null }, C).after, 100);
});

test('突破した能力は、スピンの伸びでも120で止まり、突破していない能力は100で止まる（step）', () => {
  let capped120 = 0;
  let capped100 = 0;
  for (let i = 0; i < 80; i++) {
    const { state } = tournamentState('normal', 9000 + i * 11, null, i % 8);
    // 大会のあと、次の年の spin を待つ state（大会のあとの段階の終わりなどは使わない）
    const next = E.step(state, { type: 'playTournament' }).state;
    if (next.phase !== 'spin') continue;
    const t = json(next);
    const keys = C.player.stats[t.player.kind];
    t.player.breakthroughs = [keys[0]];
    t.player.stats[keys[0]] = 119.9;
    t.player.stats[keys[1]] = 99.9;
    t.player.abilities = t.player.abilities.filter((a) => a.id !== 'limitless');
    const r = E.step(t, { type: 'spin' });
    for (const key of keys) assert.ok(r.state.player.stats[key] <= (key === keys[0] ? CAP : 100) + 1e-9, key);
    const reel0 = r.events.find((e) => e.type === 'spin').reels.find((x) => x.stat === keys[0]);
    const reel1 = r.events.find((e) => e.type === 'spin').reels.find((x) => x.stat === keys[1]);
    if (reel0 && reel0.capped) { capped120++; assert.equal(r.state.player.stats[keys[0]], CAP); }
    if (reel1 && reel1.capped) { capped100++; assert.equal(r.state.player.stats[keys[1]], 100); }
  }
  assert.ok(capped120 > 3 && capped100 > 3, '上限で止まる例が少ない: ' + capped120 + '・' + capped100);
});

// ------------------------------------------------------------------------------------------------
// 保存：v: 1・v: 2
// ------------------------------------------------------------------------------------------------

// 通しプレイで入団した選手（SavedPlayer）を1人作る
function samplePlayer(seed, mode, withLift) {
  const r = playThrough(Dopa, { seed, mode, kind: 'any', policy: 'smart', mutate: withLift ? lift : undefined });
  return r.state.result;
}

test('保存の版：v: 1 は 0〜100、v: 2 は 0〜120。範囲の外・知らない版は捨てる。混ざった Store の往復。addPlayer・replacePlayer・parse が同じ決まり', () => {
  // v: 2 の選手と v: 1 の選手を集める
  const v1 = [];
  const v2 = [];
  for (let i = 0; i < 400 && (v1.length < 6 || v2.length < 6); i++) {
    const p = samplePlayer(SEED0 + 900000 + i, 'normal', true);
    if (!p) continue;
    (p.v === 2 ? v2 : v1).push(p);
  }
  assert.ok(v1.length >= 6 && v2.length >= 6, 'v1・v2 の選手が集まらない ' + v1.length + '・' + v2.length);
  assert.ok(v2.every((p) => Object.keys(p.stats).some((k) => p.stats[k] > 100) || p.overall > 100));
  assert.ok(v1.every((p) => Object.keys(p.stats).every((k) => p.stats[k] <= 100) && p.overall <= 100));
  const ids = new Set([...v1, ...v2].map((p) => p.id));
  assert.equal(ids.size, v1.length + v2.length, 'id が重なる');
  // 混ざった Store の往復（並びを混ぜる）。parse は1人も捨てず、serialize し直しても同じ
  let store = Dopa.save.emptyStore();
  const mixed = [];
  for (let i = 0; i < 6; i++) mixed.push(v2[i], v1[i]);
  for (const p of mixed) store = Dopa.save.addPlayer(store, p).store;
  assert.equal(store.v, 1, 'Store の版は1のまま');
  assert.equal(store.players.length, 12);
  const text = Dopa.save.serialize(store);
  const back = Dopa.save.parse(text);
  assert.equal(back.ok, true);
  assert.equal(back.dropped, 0);
  assert.equal(Dopa.save.serialize(back.store), text, '往復で同じ');
  assert.equal(JSON.stringify(back.store.players.map((p) => p.v)), JSON.stringify(mixed.map((p) => p.v)));
  // 版ごとの範囲：v: 1 で100を超える選手（総合も）、v: 2 で120を超える選手、知らない版の選手は parse が捨て、addPlayer は BAD_PLAYER
  const over1 = json(v1[0]); over1.id = 'pover1'; over1.stats[Object.keys(over1.stats)[0]] = 100.5;
  const over1o = json(v1[0]); over1o.id = 'pover1o'; over1o.overall = 100.5;
  const over2 = json(v2[0]); over2.id = 'pover2'; over2.stats[Object.keys(over2.stats)[0]] = 120.01;
  const over2o = json(v2[0]); over2o.id = 'pover2o'; over2o.overall = 120.5;
  const neg = json(v2[0]); neg.id = 'pneg'; neg.stats[Object.keys(neg.stats)[0]] = -0.5;
  const v3 = json(v2[0]); v3.id = 'pv3'; v3.v = 3;
  const v0 = json(v1[0]); v0.id = 'pv0'; v0.v = 0;
  const edge2 = json(v2[0]); edge2.id = 'pedge2'; edge2.stats[Object.keys(edge2.stats)[0]] = 120; edge2.overall = Math.max(edge2.overall, 101);
  const small2 = json(v1[0]); small2.id = 'psmall2'; small2.v = 2; // 100以下の選手を v: 2 と書いても読める（形は同じ）
  const edge1 = json(v1[0]); edge1.id = 'pedge1'; edge1.stats[Object.keys(edge1.stats)[0]] = 100; // v: 1 の100ちょうど
  for (const bad of [over1, over1o, over2, over2o, neg, v3, v0]) {
    assert.equal(code(() => Dopa.save.addPlayer(Dopa.save.emptyStore(), bad)), 'BAD_PLAYER', bad.id + ' は addPlayer で BAD_PLAYER');
    const t = JSON.stringify({ v: 1, players: [bad] });
    const pr = Dopa.save.parse(t);
    assert.equal(pr.ok, true);
    assert.equal(pr.store.players.length, 0, bad.id + ' は parse が捨てる');
    assert.equal(pr.dropped, 1);
  }
  for (const good of [edge2, small2, edge1]) {
    const a = Dopa.save.addPlayer(Dopa.save.emptyStore(), good);
    assert.equal(a.store.players.length, 1, good.id);
    const pr = Dopa.save.parse(JSON.stringify({ v: 1, players: [good] }));
    assert.equal(pr.dropped, 0, good.id + ' は parse が読める');
    assert.equal(pr.store.players[0].v, good.v, '読んだだけでは版を書き換えない');
  }
  // replacePlayer も同じ決まり
  const rp = Dopa.save.replacePlayer(store, store.players[0].id, edge2);
  assert.equal(rp.store.players.length, store.players.length);
  assert.equal(rp.store.players[rp.store.players.length - 1].v, 2);
  assert.equal(code(() => Dopa.save.replacePlayer(store, store.players[0].id, over2)), 'BAD_PLAYER');
  assert.equal(code(() => Dopa.save.replacePlayer(store, store.players[0].id, over1)), 'BAD_PLAYER');
  // 混ざった Store の中の悪い選手だけが捨てられ、ほかは残る（dropped は捨てた数）
  const dirty = JSON.stringify({ v: 1, players: [json(v2[0]), over1, json(v1[1]), over2, v3, json(v2[1])] });
  const dr = Dopa.save.parse(dirty);
  assert.equal(dr.dropped, 3);
  assert.equal(JSON.stringify(dr.store.players.map((p) => p.id)), JSON.stringify([v2[0].id, v1[1].id, v2[1].id]));
  // 前の版の形（v: 1 で100以下、チームメイトの evalRank が SS でない）は、今までどおり v: 1 で読み・書く
  const oldText = JSON.stringify({ v: 1, players: [json(v1[0]), json(v1[1])] });
  const old = Dopa.save.parse(oldText);
  assert.equal(old.dropped, 0);
  assert.equal(Dopa.save.serialize(old.store), oldText, 'v: 1 の選手は書き直しても v: 1 のまま、同じ文字列');
});

test('toSavedPlayer の版：丸めたあとで能力か総合が100を超えたときだけ v: 2（100.004 は 100 に丸まるので v: 1）', () => {
  let state = null;
  for (let i = 0; i < 40 && !state; i++) {
    const r = playThrough(Dopa, { seed: SEED0 + 100 + i, mode: 'normal', kind: 'batter', policy: 'smart' });
    if (r.state.result) state = r.state;
  }
  assert.ok(state, '入団で終わった state');
  const keys = C.player.stats[state.player.kind];
  const mk = (stats, breakthroughs) => {
    const s = json(state);
    for (const k of keys) s.player.stats[k] = stats[k];
    s.player.breakthroughs = breakthroughs;
    return E.toSavedPlayer(s);
  };
  const all = (v) => Object.fromEntries(keys.map((k) => [k, v]));
  assert.equal(mk(all(50), []).v, 1);
  assert.equal(mk(all(100), []).v, 1, '100ちょうど');
  assert.equal(mk(Object.assign(all(50), { [keys[0]]: 100.004 }), []).v, 1, '丸めて100');
  assert.equal(mk(Object.assign(all(50), { [keys[0]]: 100.006 }), ['x']).v, 2, '丸めて100.01');
  assert.equal(mk(Object.assign(all(50), { [keys[0]]: 120 }), [keys[0]]).v, 2);
  const high = mk(all(110), keys.slice());
  assert.equal(high.v, 2, '全能力110');
  assert.ok(high.overall > 100, '総合も100超');
  // 能力が100でも総合は100を超えない（100以下の能力だけなら総合は100以下）
  const lo = mk(all(100), []);
  assert.ok(lo.overall <= 100);
  // v: 2 の選手は、読み戻して同じ
  const back = Dopa.save.parse(JSON.stringify({ v: 1, players: [high] }));
  assert.equal(back.dropped, 0);
  assert.equal(JSON.stringify(back.store.players[0]), JSON.stringify(high));
});

// ------------------------------------------------------------------------------------------------
// SS・球速・伸びの上限の札
// ------------------------------------------------------------------------------------------------

test('ランク：切り捨てて101以上が SS、80〜100 は S。能力・総合・チームメイトの評価で同じ表', () => {
  const V = Dopa.view;
  assert.equal(V.rank(120), 'SS');
  assert.equal(V.rank(101), 'SS');
  assert.equal(V.rank(101.5), 'SS');
  assert.equal(V.rank(100.99), 'S', '切り捨てて100');
  assert.equal(V.rank(100), 'S');
  assert.equal(V.rank(80), 'S');
  assert.equal(V.rank(79.99), 'A');
  assert.equal(V.rank(70), 'A');
  assert.equal(V.rank(0), 'G');
  assert.equal(JSON.stringify(C.stats.ranks.map((r) => r.rank)), JSON.stringify(['SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F', 'G']));
  // チームメイト：SS のボーナスは M14・M15 では S と同じ +5%、M16（Q2）から +6%（S は +5% のまま）。
  // チームメイトの評価（score = 総合 + 伸びしろ補正）が101以上で SS
  assert.equal(C.teammates.bonusByRank.SS, 0.06);
  assert.ok(C.teammates.bonusByRank.SS > C.teammates.bonusByRank.S, 'M16：SS は S より高い');
  let sp = null;
  for (let i = 0; i < 300 && !sp; i++) {
    const p = samplePlayer(SEED0 + 800000 + i, 'normal', true);
    if (p && p.v === 2 && p.overall + p.potentialAdjust >= 101) sp = p;
  }
  assert.ok(sp, '評価が101以上の選手');
  const ev = E.teammateEval(sp);
  assert.equal(ev.rank, 'SS');
  // SS のボーナスは基本の +6%（M16。特殊能力の加算を除く）。S は +5%。評価の表から別に確かめる
  assert.equal(C.teammates.bonusByRank.SS, 0.06);
  assert.equal(C.teammates.bonusByRank.S, 0.05);
  assert.ok(ev.bonus >= C.teammates.bonusByRank.SS - 1e-9, 'SS のボーナスは基本の +6% 以上');
  // M15 の値（SS は +5%）の config では、SS も S と同じ +5%（M16 の前と同じ）
  const evM15 = E.teammateEval(sp, m15Config(Dopa));
  assert.ok(evM15.bonus >= 0.05 - 1e-9 && evM15.bonus < ev.bonus + 1e-9, 'M15 の値では SS は +5%');
  // SS の選手は v: 2 でチームメイトにできる。連れていって入団した選手の evalRank に SS が入り、v: 1／2 のどちらでも保存・読み戻しできる
  let s = E.newGame({ seed: 4242, now: 1 }).state;
  s = E.step(s, { type: 'chooseMode', mode: 'normal' }).state;
  s = E.step(s, { type: 'createPlayer', name: 'ドパ', position: 'short' }).state;
  const out = E.step(s, { type: 'chooseTeammates', teammates: [json(sp)] });
  assert.equal(out.state.teammates[0].eval.rank, 'SS');
  assert.ok(out.state.teammateBonus > 0);
  assert.equal(code(() => E.step(s, { type: 'chooseTeammates', teammates: [Object.assign(json(sp), { v: 3 })] })), 'BAD_ACTION', '知らない版の選手はチームメイトにできない');
  const over = json(sp); over.stats[Object.keys(over.stats)[0]] = 121;
  assert.equal(code(() => E.step(s, { type: 'chooseTeammates', teammates: [over] })), 'BAD_ACTION', '121の選手はチームメイトにできない');
  const mate = { id: 'pmate1', name: sp.name, evalRank: 'SS', inherited: null };
  const ok = Dopa.save.parse(JSON.stringify({ v: 1, players: [Object.assign(json(sp), { id: 'pssteam', teammates: [mate] })] }));
  assert.equal(ok.dropped, 0, 'teammates[].evalRank に SS が入った選手を読める');
});

test('球速：高校以上の表示の上限は170km/h（120で170）、100以下の表示は今までどおり。伸びの上限の札は能力の上限の数を出す', () => {
  const V = Dopa.view;
  const sp = C.player.velocity;
  assert.ok(sp, 'player.velocity');
  const stages = ['high', 'university', 'workHigh', 'workUniv'];
  for (const stg of stages) {
    assert.equal(V.velocityKmh(100, stg), 160, stg + ' の100は160km/h');
    assert.equal(V.velocityKmh(120, stg), 170, stg + ' の120は170km/h');
    assert.equal(V.velocityKmh(150, stg), 170, stg + ' は170で頭打ち');
    assert.equal(V.velocityKmh(50, stg), 135, stg + ' の50は135km/h');
  }
  // 小学・中学の式は変わらない（企画書の表：小学 70 + 0.8v 上限115、中学 90 + 0.7v 上限140）
  assert.equal(V.velocityKmh(50, 'elementary'), 110);
  assert.equal(V.velocityKmh(100, 'elementary'), 115);
  assert.equal(V.velocityKmh(50, 'junior'), 125);
  assert.equal(V.velocityKmh(100, 'junior'), 140);
  assert.equal(V.velocityKmh(120, 'junior'), 140, '中学は突破しても140で頭打ち（突破が起きない段階の表示）');
  // 段階を省くと高校の式
  assert.equal(V.velocityKmh(120), 170);
  assert.equal(V.velocityKmh(100), 160);
  // 伸びの上限の札（view.gainNote）
  assert.equal(V.gainNote('capped', 'normal', 120), '能力の上限 120 に届いた');
  assert.equal(V.gainNote('capped', 'normal', 100), '能力の上限 100 に届いた');
  assert.equal(V.gainNote('capped', 'normal'), '能力の上限 ' + WALL('normal') + ' に届いた', 'cap を省くとモードの上限');
  assert.equal(V.gainNote('capped', 'easy'), '能力の上限 ' + WALL('easy') + ' に届いた');
  assert.ok(V.gainNote('halved', 'normal').includes(String(C.slot.highStatThreshold)));
});
