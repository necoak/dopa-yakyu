'use strict';
// T-1602（M16 の Q1〜Q4 のエンジンの検証）。dev-engine の単体テスト（tests/engine/m16-t1601.test.js）とは別に、通しプレイと
// 前の版のエンジンを使って、操作の道筋に頼らない言い方で確かめる。企画書「改善の反映（M16）」と docs/api.md 20節に合わせる。
//   Q1：引き直しは何回でも（pending の形・left の null）は m14-t1402.test.js（上限なしと M15 の値の両方）と helpers.js の assertState
//   Q2：成長ボーナスの合計に上限がなく、SS は +6%、3人で最大 +36%。大会の上の段に +36% が効く
//   Q3：ドパゾーンの年は、ケガの年・候補なしの年を除いて、特大以上のリールが必ず1本以上ある（通しプレイの全 spin を数える）
//   Q4：特殊能力を6つ以上持てる。保存して読み直せる。前の版（HEAD 3fb3ff0）のエンジンで読むと、6つ以上持つ選手だけが捨てられ、
//       ほかの選手は無傷
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { loadEngine, playThrough, assertResult, makeRand, json, m15Config, teammateBonusCeiling, abilityLengthLimit } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const core = Dopa.core;
const MODES = Object.keys(C.modes);
const N = Number(process.env.DOPA_FLOW_N_M16) || 300;
const OLD_HEAD = '3fb3ff0'; // M16 の起点（前の版）。D-188 (8)・docs/api.md 20.3

const iTriple = C.slot.outcomes.findIndex((o) => o.id === C.slot.tripleOrBetterFrom);
assert.ok(iTriple > 0);
const isTriple = (id) => C.slot.outcomes.findIndex((o) => o.id === id) >= iTriple;

// ---------------------------------------------------------------------------
// Q2：成長ボーナス
// ---------------------------------------------------------------------------

test('Q2：teammateBonusMax は SS 3人の最大 +36%（企画書の式を別に計算して合う）。上限は null。大会の上の段に +36% が効く', () => {
  assert.equal(C.teammates.bonusCap, null);
  assert.equal(C.teammates.bonusByRank.SS, 0.06);
  assert.equal(E.teammateBonusMax(), 0.36);
  assert.equal(teammateBonusCeiling(C), 0.36);
  // 参照モード（M15 の値）は +31.5%（数の上限 0.15 とは別に、天井の式は最大の積）
  const REF = Dopa.createConfig(Dopa.configPatches.reference);
  assert.equal(REF.teammates.bonusCap, 0.15);
  assert.equal(REF.teammates.bonusByRank.SS, 0.05);
  assert.equal(E.teammateBonusMax(REF), 0.315);
  // 成長ボーナスだけを変えて大会の分布を比べる：+36% は +15% より上の段の倍率が大きく（0.15 に切られていない）、分布の和は1、いちばん下は0以上
  for (const schoolType of Object.keys(C.schools.types)) {
    const dist = (bonus) => core.tournament.distFor({ schoolType, teammateBonus: bonus, abilities: [], mode: 'normal' }, C);
    const m = (bonus) => core.tournament.upperMult({ teammateBonus: bonus, abilities: [] }, C).mult;
    assert.ok(Math.abs(m(0.36) - (1 + C.teammates.tournament.perBonus * 0.36)) < 1e-12, '倍率は 1 + 係数 × 0.36（0.15 や 0 に切られていない）');
    assert.ok(m(0.36) > m(0.15) && m(0.15) > m(0), '倍率が増える');
    const a = dist(0.15);
    const b = dist(0.36);
    assert.ok(Math.abs(a.reduce((x, y) => x + y, 0) - 1) < 1e-9 && Math.abs(b.reduce((x, y) => x + y, 0) - 1) < 1e-9, schoolType + ' 分布の和は1');
    assert.ok(a.every((p) => p >= -1e-12) && b.every((p) => p >= -1e-12), schoolType + ' 確率は0以上');
    assert.ok(b[0] <= a[0] + 1e-12, schoolType + ' +36% はいちばん下が +15% 以下');
    assert.ok(b.slice(-1)[0] >= a.slice(-1)[0] - 1e-12, schoolType + ' +36% はいちばん上が +15% 以上');
  }
  // 状態で効く：newGame の teammateBonus を 0.15 と 0.36 にして同じシードで遊ぶと、+36% は大会の上の段が多い（大数）
  const upperSum = (bonus) => {
    let upper = 0;
    for (let seed = 1; seed <= 150; seed++) {
      let s = E.newGame({ seed, now: 1, teammateBonus: bonus }).state;
      assert.equal(s.teammateBonus, bonus, '成長ボーナスは newGame で切られない');
      s = E.step(s, { type: 'chooseMode', mode: 'normal' }).state;
      s = E.step(s, { type: 'createPlayer', name: 'ドパ', position: 'short' }).state;
      for (let i = 0; i < 300 && s.phase !== 'result'; i++) {
        const r = E.step(s, Dopa.sim.autoAction(s, { policy: 'smart', mode: 'normal', position: 'short' }));
        for (const e of r.events) if (e.type === 'tournament' && e.tier >= C.tournament.upperFromTier) upper++;
        s = r.state;
      }
    }
    return upper;
  };
  const u15 = upperSum(0.15);
  const u36 = upperSum(0.36);
  assert.ok(u36 > u15, '+36% は +15% より、大会の上の段が多い: ' + u36 + ' / ' + u15);
});

// ---------------------------------------------------------------------------
// Q3：ドパゾーンの年の保証（通しプレイ）
// ---------------------------------------------------------------------------

test('Q3：通しプレイの全スピン。ゾーンの年は、ケガの年・候補なしの年を除いて、特大以上のリールが1本以上ある。zoneBoost は置き換えた1本', () => {
  const rand = makeRand(1602);
  const st = {
    spins: 0, zoneSpins: 0, injuredZone: 0, eligible: 0, hit: 0, boosted: 0, boostNatural: 0, noCandidate: 0, boostStats: {},
    gainSum: 0, gainSmall: 0, nonZoneBoost: 0, byMode: { normal: 0, easy: 0, veryEasy: 0 },
  };
  for (let i = 0; i < N; i++) {
    const mode = MODES[i % MODES.length];
    const kind = i % 2 ? 'pitcher' : 'batter';
    let pre = null;
    const r = playThrough(Dopa, {
      seed: 160200 + i, mode, kind, policy: i % 4 < 2 ? 'smart' : 'random', back: i % 5 === 0, reroll: i % 3 === 0,
      beforeStep: (state, action) => { pre = { state, action }; },
      onStep: (state, action, events) => {
        for (const e of events) {
          if (e.type !== 'spin') continue;
          assert.ok(pre && pre.action.type === 'spin', 'spin の前の state がある');
          const before = pre.state;
          st.spins++;
          assert.ok('zoneBoost' in e, 'spin.zoneBoost のキーがいつも入る');
          const tripleReels = e.reels.filter((x) => isTriple(x.outcome));
          if (!e.zone) {
            assert.equal(e.zoneBoost, null, 'ゾーンでない年に zoneBoost');
            continue;
          }
          st.zoneSpins++;
          // 判定の対象：ケガの年でなく、スピンの前の値が上限に届かず特大以上の重みが正の能力がある年
          const ctx = { mode: e.multInfo.mode, genius: before.player.genius, zone: true, abilities: before.player.abilities.map((a) => a.id) };
          const eligible = !e.injured && e.reels.some((x) => {
            const cap = E.statCapOf(before.player, x.stat, e.multInfo.mode);
            if (!(before.player.stats[x.stat] < cap)) return false;
            const table = core.slot.outcomeTable(ctx, x.stat, C);
            return table.slice(iTriple).reduce((s, t) => s + t.prob, 0) > 0;
          });
          if (e.injured) {
            st.injuredZone++;
            assert.equal(e.zoneBoost, null, 'ケガの年に保証は起きない');
            assert.equal(tripleReels.length, 0, 'ケガの年は全リール伸びなし');
          } else if (eligible) {
            st.eligible++;
            assert.ok(tripleReels.length >= 1, 'ゾーンの年に特大以上が1本もない: seed ' + (160200 + i));
            st.hit++;
          } else {
            st.noCandidate++;
            assert.equal(e.zoneBoost, null, '候補なしの年に保証は起きない');
          }
          for (const x of e.reels) assert.equal(x.before, before.player.stats[x.stat], 'リールの before はスピンの前の値');
          if (e.zoneBoost !== null) {
            st.boosted++;
            st.boostStats[e.zoneBoost] = (st.boostStats[e.zoneBoost] || 0) + 1;
            // 保証が起きた年は、特大以上のリールが置き換えた1本だけ（保証はふつうに回して1本もないときだけ起きる）
            assert.equal(tripleReels.length, 1, '保証の年の特大以上は1本だけ');
            assert.equal(tripleReels[0].stat, e.zoneBoost);
            assert.ok(C.player.stats[state.player.kind].includes(e.zoneBoost));
            const reel = tripleReels[0];
            assert.ok(reel.before < E.statCapOf(before.player, reel.stat, e.multInfo.mode), '保証の候補は上限未満');
            assert.equal(state.player.stats[reel.stat], reel.after, '置き換えたリールの after が選手の能力と同じ（stats も置き換わっている）');
            st.gainSum += reel.gain;
            if (reel.gain < 3) st.gainSmall++;
          } else if (tripleReels.length > 0) st.boostNatural++;
          // どのリールも after が選手の能力と同じ（置き換えのあとでも）
          for (const x of e.reels) assert.equal(state.player.stats[x.stat], x.after, x.stat + ' の after');
        }
      },
    });
    assertResult(Dopa, r.state, mode, r.log);
    st.byMode[mode]++;
  }
  assert.ok(st.zoneSpins > 100 && st.eligible > 100, 'ゾーンの年が足りない: ' + JSON.stringify(st));
  assert.equal(st.hit, st.eligible, '判定の対象の年のうち特大以上が出た年');
  assert.ok(st.boosted > 5 && st.boostNatural > 5, '保証が起きた年と、ふつうに特大以上が出た年の両方が通る: ' + JSON.stringify(st));
  assert.ok(Object.keys(st.boostStats).length >= 3, '保証で選ばれる能力がばらける: ' + JSON.stringify(st.boostStats));
  if (process.env.DOPA_FLOW_VERBOSE) process.stderr.write('Q3 ' + JSON.stringify(st) + '\n');
});

test('Q3：ゾーンの保証を切った config（M15 の値）では、ゾーンの年でも特大以上が1本もない年がある（保証がこの検査で効いていることの確かめ）', () => {
  const M15 = m15Config(Dopa);
  assert.equal(M15.zone.guaranteeTripleOrBetter, false);
  let none = 0;
  let zoneSpins = 0;
  for (let seed = 1; seed <= 150; seed++) {
    let s = E.newGame({ seed, now: 1 }, M15).state;
    s = E.step(s, { type: 'chooseMode', mode: 'normal' }, M15).state;
    s = E.step(s, { type: 'createPlayer', name: 'ドパ', position: seed % 2 ? 'short' : 'pitcher' }, M15).state;
    for (let i = 0; i < 300 && s.phase !== 'result'; i++) {
      const r = E.step(s, Dopa.sim.autoAction(s, { policy: 'smart', mode: 'normal', position: seed % 2 ? 'short' : 'pitcher' }), M15);
      for (const e of r.events) {
        if (e.type !== 'spin' || !e.zone || e.injured) continue;
        zoneSpins++;
        assert.equal(e.zoneBoost, null, 'M15 の値では保証は起きない');
        if (!e.reels.some((x) => isTriple(x.outcome))) none++;
      }
      s = r.state;
    }
  }
  assert.ok(zoneSpins > 20 && none > 0, '保証なしではゾーンの年に特大以上のない年がある: ' + none + '/' + zoneSpins);
});

// ---------------------------------------------------------------------------
// Q4：特殊能力が6つ以上
// ---------------------------------------------------------------------------

// 持てる特殊能力の全部（才・レア・マイナス）の識別子（選手の区分に合わせる）
function allAbilityIds(kind) {
  return core.abilities.talentIdsFor(kind, C).concat(core.abilities.rareIds(C), core.abilities.minusIds(C));
}

// 1年目の最初のスピンの前に、特殊能力を指定の数だけ持たせて（mutate）最後まで遊ぶ。入団した選手（保存する形）を返す
function playWithAbilities(seed, count, mode) {
  let given = false;
  const r = playThrough(Dopa, {
    seed, mode, kind: seed % 2 ? 'pitcher' : 'batter', policy: 'smart',
    mutate: (state) => {
      if (given || state.phase !== 'spin' || !state.player) return state;
      given = true;
      const have = new Set(state.player.abilities.map((a) => a.id));
      for (const id of allAbilityIds(state.player.kind)) {
        if (state.player.abilities.length >= count) break;
        if (have.has(id)) continue;
        state.player.abilities.push(core.abilities.makeEntry(id, 'start', null, 0, null, C));
      }
      // ドラフトにかかるよう、能力もそろえる（減らさない）
      for (const k of Object.keys(state.player.stats)) state.player.stats[k] = Math.max(state.player.stats[k], 60);
      return state;
    },
  });
  return r.state;
}

test('Q4：特殊能力を6つ以上〜全部持って最後まで遊べる。重複・範囲外なし。入団した選手は保存して読み直せる（往復で同じ）', () => {
  const limit = abilityLengthLimit(C);
  assert.equal(C.abilities.maxCount, null);
  assert.equal(limit, core.abilities.lengthLimit(C), '長さの上限は config の識別子の数と合う');
  let joined = 0;
  let sixPlus = 0;
  let maxHeld = 0;
  let store = Dopa.save.emptyStore();
  for (let i = 0; i < 40; i++) {
    const count = [6, 7, 9, 12, 100][i % 5];
    const s = playWithAbilities(2000 + i, count, MODES[i % 3]);
    assert.equal(s.phase, 'result');
    const ab = s.player.abilities;
    assert.equal(new Set(ab.map((a) => a.id)).size, ab.length, '重複');
    assert.ok(ab.length <= limit);
    assert.ok(!s.career || true);
    if (s.result) {
      joined++;
      assert.equal(s.result.abilities.length, ab.length, '保存の形の特殊能力の数');
      if (ab.length >= 6) sixPlus++;
      maxHeld = Math.max(maxHeld, ab.length);
      const one = Dopa.save.parse(Dopa.save.serialize(Dopa.save.addPlayer(Dopa.save.emptyStore(), s.result).store));
      assert.equal(one.ok, true);
      assert.equal(one.dropped, 0, '6つ以上持つ選手が読み直しで捨てられた');
      assert.equal(JSON.stringify(one.store.players[0]), JSON.stringify(json(s.result)), '往復で同じ');
      store = Dopa.save.addPlayer(store, s.result).store;
    }
  }
  assert.ok(joined >= 10 && sixPlus >= 5 && maxHeld >= 8, '入団した6つ以上の選手が足りない: ' + [joined, sixPlus, maxHeld]);
  // 名鑑の往復
  const back = Dopa.save.parse(Dopa.save.serialize(store));
  assert.equal(back.dropped, 0);
  assert.equal(JSON.stringify(back.store), JSON.stringify(json(store)));
});

test('Q4：abilityMissed（reason: full）は上限なしでは出ない。M15 の値（5つまで）では出る。6つ以上持つ選手をチームメイトにして最後まで遊べる', () => {
  let fullEvents = 0;
  for (let i = 0; i < 80; i++) {
    const r = playThrough(Dopa, { seed: 3000 + i, mode: MODES[i % 3], kind: 'any', policy: 'smart', mutate: (state) => {
      if (state.phase === 'spin' && state.career && state.career.year === 1 && state.player.abilities.length < 4) {
        const have = new Set(state.player.abilities.map((a) => a.id));
        for (const id of allAbilityIds(state.player.kind).slice(0, 8)) if (!have.has(id) && state.player.abilities.length < 4) state.player.abilities.push(core.abilities.makeEntry(id, 'start', null, 0, null, C));
      }
      return state;
    } });
    for (const l of r.log) for (const e of l.events) if (e.type === 'abilityMissed' && e.reason === 'full') fullEvents++;
  }
  assert.equal(fullEvents, 0, '上限なしなのに full で逃した');
  // M15 の値：5つ持った選手がひらめきなどで足そうとすると full で逃す
  const M15 = m15Config(Dopa);
  const player = { abilities: [] };
  for (const id of allAbilityIds('batter').slice(0, 5)) player.abilities.push(core.abilities.makeEntry(id, 'start', null, 0, null, M15));
  assert.equal(core.abilities.add(player.abilities, core.abilities.makeEntry(allAbilityIds('batter')[5], 'flash', 'high', 3, null, M15), M15).result, 'full');
  assert.equal(core.abilities.add(player.abilities, core.abilities.makeEntry(allAbilityIds('batter')[5], 'flash', 'high', 3, null, C), C).result, 'added');
  assert.equal(core.abilities.add(player.abilities, player.abilities[0], C).result, 'owned');
  // 6つ以上持つ選手（名鑑）をチームメイトにしても、評価・継承・最後まで遊べる
  let mate = null;
  for (let i = 0; !mate; i++) {
    assert.ok(i < 30);
    const s = playWithAbilities(4000 + i, 8, 'normal');
    if (s.result && s.result.abilities.length >= 6) mate = Dopa.save.parse(Dopa.save.serialize(Dopa.save.addPlayer(Dopa.save.emptyStore(), s.result).store)).store.players[0];
  }
  const ev = E.teammateEval(mate);
  assert.ok(Number.isFinite(ev.bonus) && ev.bonus > 0);
  for (let i = 0; i < 6; i++) {
    const r = playThrough(Dopa, { seed: 5000 + i, mode: 'normal', kind: 'any', policy: 'smart', teammates: [json(mate)] });
    assert.equal(r.state.teammates.length, 1);
    assert.ok(r.state.player.abilities.length <= abilityLengthLimit(C));
    assert.equal(new Set(r.state.player.abilities.map((a) => a.id)).size, r.state.player.abilities.length);
  }
});

test('Q4：保存データの検査。長さは識別子の数まで読める。それを超える選手は捨てる。同じ識別子の2つ目・知らない識別子は読まない（例外なし）', () => {
  const sample = Dopa.fixtures.samplePlayers(7, 6);
  const kind = sample[0].kind;
  const ids = allAbilityIds(kind);
  // SavedPlayer.abilities は識別子（文字列）の配列
  const make = (abilities, k) => Object.assign(json(sample[k || 0]), { abilities: abilities.slice() });
  const ok = Dopa.save.parse(JSON.stringify({ v: C.save.storeVersion, players: [make(ids.slice(0, 6)), make(ids.slice(0, 11), 1)] }));
  assert.equal(ok.dropped, 0, '6つ・11つは読める');
  assert.equal(ok.store.players[0].abilities.length, 6);
  assert.equal(ok.store.players[1].abilities.length, 11);
  // 区分に関係なく、識別子の総数（才・レア・マイナス）を超える長さは読まない
  const total = abilityLengthLimit(C);
  const over = make(ids.slice(0, 3)).abilities;
  while (over.length <= total) over.push(ids[0]);
  const bad = Object.assign(make(ids.slice(0, 3), 2), { abilities: over });
  const dup = make(ids.slice(0, 4), 3);
  dup.abilities.push(dup.abilities[0]);
  const unknown = make(ids.slice(0, 3), 4);
  unknown.abilities.push('nonexistent:x');
  const r = Dopa.save.parse(JSON.stringify({ v: C.save.storeVersion, players: [bad, dup, unknown, make(ids.slice(0, 6), 5)] }));
  assert.equal(r.ok, true);
  // 長さの上限を超える選手だけが捨てられる。同じ識別子の2つ目・知らない識別子は今までどおり、その1つだけを読まない（選手は残る）
  assert.equal(r.dropped, 1, '長さ超えの1人だけが捨てられる: ' + r.dropped);
  assert.equal(r.store.players.length, 3);
  assert.equal(JSON.stringify(r.store.players.map((p) => p.abilities.length)), '[4,3,6]');
  assert.equal(new Set(r.store.players[0].abilities).size, 4, '重複は1つにまとまる');
  // M15 の値（5つまで）では、6つの選手は読まない（今までどおり）
  const r15 = Dopa.save.parse(JSON.stringify({ v: C.save.storeVersion, players: [make(ids.slice(0, 5)), make(ids.slice(0, 6), 1)] }), m15Config(Dopa));
  assert.equal(r15.dropped, 1);
  assert.equal(r15.store.players.length, 1);
});

// ---------------------------------------------------------------------------
// 前の版（HEAD 3fb3ff0）のエンジンで M16 の保存データを読む（D-188 (8)、docs/api.md 20.3）
// ---------------------------------------------------------------------------

// git の履歴から、前の版の src/engine を一時のフォルダに写して読み込む（git worktree は使わない）。履歴にない環境では null
function loadOldEngine() {
  try {
    const root = path.resolve(__dirname, '..', '..');
    const show = (rel) => execFileSync('git', ['show', OLD_HEAD + ':' + rel], { cwd: root, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8');
    const order = JSON.parse(show('src/engine/order.json'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dopa-old-'));
    const context = vm.createContext({});
    for (const file of order) {
      const code = show('src/engine/' + file);
      fs.writeFileSync(path.join(dir, file), code);
      vm.runInContext(code, context, { filename: path.join(dir, file) });
    }
    fs.rmSync(dir, { recursive: true, force: true });
    return vm.runInContext('globalThis.Dopa', context);
  } catch (e) {
    return null;
  }
}

test('前の版との互換：M16 の保存データ（6つ以上と5つ以下をまぜる）を前の版のエンジンで読むと、捨てた数が6つ以上の選手の数と同じで、ほかの選手は無傷', (t) => {
  const Old = loadOldEngine();
  if (!Old) { t.skip('前の版（' + OLD_HEAD + '）を git の履歴から読めない環境'); return; }
  assert.equal(Old.config.abilities.maxCount, 5, '前の版は特殊能力5つまで');
  assert.equal(Old.config.teammates.bonusCap, 0.15);
  // M16 で保存した名鑑：5つ以下の選手と6つ以上の選手をまぜる（ほとんどは通しプレイで入団した選手、足りなければ見本の選手）
  let store = Dopa.save.emptyStore();
  const counts = [];
  for (let i = 0; i < 60; i++) {
    const count = [0, 2, 5, 6, 8, 11][i % 6];
    const s = playWithAbilities(6000 + i, count, MODES[i % 3]);
    if (!s.result) continue;
    store = Dopa.save.addPlayer(store, s.result).store;
    counts.push(s.result.abilities.length);
  }
  for (const p of Dopa.fixtures.samplePlayers(11, 6)) {
    if (store.players.some((x) => x.id === p.id)) continue;
    store = Dopa.save.addPlayer(store, p).store;
    counts.push(p.abilities.length);
  }
  const text = Dopa.save.serialize(store);
  const n6 = store.players.filter((p) => p.abilities.length >= 6).length;
  const n5 = store.players.length - n6;
  assert.ok(n6 >= 6 && n5 >= 6, '6つ以上と5つ以下の両方が入っている: ' + n6 + '/' + n5);
  // 新しいエンジンで読んだ名鑑は無傷
  const self = Dopa.save.parse(text);
  assert.equal(self.dropped, 0);
  assert.equal(self.store.players.length, store.players.length);
  // 前のエンジンで読む
  const old = Old.save.parse(text);
  assert.equal(old.ok, true, '前の版が名鑑全体を読めない: ' + old.error);
  assert.equal(old.dropped, n6, '前の版が捨てた数（' + old.dropped + '）が6つ以上持つ選手の数（' + n6 + '）と違う');
  assert.equal(old.store.players.length, n5);
  const survivors = self.store.players.filter((p) => p.abilities.length <= 5);
  assert.equal(JSON.stringify(old.store.players), JSON.stringify(survivors), '前の版で読めた選手は、新しい版で読んだ中身と同じ（無傷）');
  // 前の版で読み直して保存し直しても、新しい版で読める（5つ以下の選手は同じ）
  const resaved = Dopa.save.parse(Old.save.serialize(old.store));
  assert.equal(resaved.dropped, 0);
  assert.equal(JSON.stringify(resaved.store.players), JSON.stringify(survivors));
  // 古い名鑑の読み込みの例外もなし：ゆがませたデータでも前の版は例外を投げない
  assert.doesNotThrow(() => Old.save.parse(text.slice(0, text.length >> 1)));
});

// ---------------------------------------------------------------------------
// 古い保存データ（M5〜M15）が新しい版で読める（legacy-save*.test.js が本体。ここでは上限なしの config で全部が通ることだけ確かめる）
// ---------------------------------------------------------------------------

test('M16 の config の既定は、上限のキーが null で、補助関数（isFull・lengthLimit・clampBonus・rerollInfo）が null を扱う', () => {
  assert.equal(C.player.reroll.max, null);
  assert.equal(C.abilities.maxCount, null);
  assert.equal(C.teammates.bonusCap, null);
  assert.equal(C.zone.guaranteeTripleOrBetter, true);
  assert.equal(C.player.reroll.guardAfterGeniusMs, 600);
  assert.equal(core.abilities.isFull(new Array(30).fill({}), C), false);
  assert.equal(core.teammates.clampBonus(0.36, C), 0.36);
  assert.equal(core.teammates.clampBonus(-1, C), 0);
  assert.equal(core.game.rerollInfo({ setup: { rerolls: 99 } }, C).canReroll, true);
  const M15 = m15Config(Dopa);
  assert.equal(core.abilities.isFull(new Array(5).fill({}), M15), true);
  assert.equal(core.teammates.clampBonus(0.36, M15), 0.15);
  assert.equal(core.game.rerollInfo({ setup: { rerolls: 3 } }, M15).canReroll, false);
});

// ---------------------------------------------------------------------------
// M15 の値の config では、前の版（HEAD 3fb3ff0）のエンジンと同じ events・state（M16 で足したキーを除く。docs/api.md 20節の冒頭）
// ---------------------------------------------------------------------------

test('M15 の値に戻した config では、前の版のエンジンと events・state・乱数が同じ（引き直し・戻る・チームメイトを含む通しプレイ。足したキーを除く）', (t) => {
  const Old = loadOldEngine();
  if (!Old) { t.skip('前の版（' + OLD_HEAD + '）を git の履歴から読めない環境'); return; }
  const M15 = m15Config(Dopa);
  // M16 で足したキー：spin.zoneBoost、pending chooseTeammates の rerolls・canReroll（それ以外が同じであること）
  const strip = (x) => {
    const c = JSON.parse(JSON.stringify(x));
    const walk = (o) => {
      if (Array.isArray(o)) { o.forEach(walk); return; }
      if (!o || typeof o !== 'object') return;
      if (o.type === 'spin' && 'zoneBoost' in o) delete o.zoneBoost;
      if (o.type === 'chooseTeammates') { delete o.rerolls; delete o.canReroll; }
      Object.values(o).forEach(walk);
    };
    walk(c);
    return JSON.stringify(c);
  };
  const mates = Dopa.fixtures.samplePlayers(21, 3);
  let plays = 0;
  let steps = 0;
  for (let i = 0; i < 90; i++) {
    const mode = MODES[i % 3];
    const position = ['short', 'pitcher', 'catcher', 'outfield'][i % 4];
    const policy = i % 2 ? 'random' : 'smart';
    let a = E.newGame({ seed: 8000 + i, now: 1 }, M15);
    let b = Old.engine.newGame({ seed: 8000 + i, now: 1 });
    assert.equal(strip(a.state), strip(b.state));
    let sa = a.state;
    let sb = b.state;
    const rerolls = i % 4; // 0〜3回
    let rerolled = 0;
    for (let k = 0; k < 400 && sa.phase !== 'result'; k++) {
      let action;
      if (sa.phase === 'teammates' && rerolled < rerolls) { action = { type: 'reroll' }; rerolled++; }
      else if (sa.phase === 'teammates' && i % 3 === 0) action = { type: 'chooseTeammates', teammates: json(mates.slice(0, 1 + (i % 3))) };
      else action = Dopa.sim.autoAction(sa, { policy, mode, position, name: 'ドパ', teammates: [] });
      const ra = E.step(sa, action, M15);
      const rb = Old.engine.step(sb, action);
      assert.equal(strip(ra.events), strip(rb.events), 'events seed ' + (8000 + i) + ' step ' + k + ' ' + action.type);
      assert.equal(strip(ra.state), strip(rb.state), 'state seed ' + (8000 + i) + ' step ' + k);
      sa = ra.state;
      sb = rb.state;
      steps++;
    }
    plays++;
  }
  assert.ok(plays === 90 && steps > 1500, steps + ' steps');
});
