'use strict';
// T-1203（M12「ゲームの仕組みの再点検」の検証）の通しプレイの検査。企画書「ゲームの仕組みの再点検（M12）」Z1〜Z3・N1〜N3、D-112、
// docs/api.md 8・9・13・16節の M12。画面そのものは tools/shot.mjs の自己テスト（selftest-m12.js）で確かめ、ここはエンジンの値を確かめる。
//   1. 通しプレイ：spin イベントの zoneYears が、そのスピンの前の state の career.zoneYears と同じ（Z1。結果を先に見せない根拠）。
//      その step の最後の zone イベントの years が、step のあとの state の career.zoneYears と同じ（札を次の年へ切り替える値）
//   2. 通しプレイ：ゾーンの知らせが出る道筋（スピン・大会・進学先・ドラフト・チームメイト）を数え、全部で起きていること。
//      同じ年の「終了」→「大当たりで突入」（再突入）が起きていること、そのときの state の zoneYears が1であること（Z3）
//   3. おまかせの名前：名鑑の名前を avoid に渡して続けて押しても、名鑑と同じ名前・名鑑の姓・直前と同じ姓が出ない（N1・N3）。
//      全4800通りの名前から、姓が前方一致で別の姓に当たらない（avoid の名前が自分の姓に当たる）
//   4. avoid の決まり：並び・重複で変わらない、文字列でない要素は無視、全部の姓が使われても名前は違う、state に触らない
//
// 回数：DOPA_FLOW_N（既定 300）、最初のシード：DOPA_FLOW_SEED（既定 800000）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, playThrough, makeRand } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const N = Math.max(1, parseInt(process.env.DOPA_FLOW_N, 10) || 300);
const SEED0 = Number.isInteger(parseInt(process.env.DOPA_FLOW_SEED, 10)) ? parseInt(process.env.DOPA_FLOW_SEED, 10) : 800000;
const MODES = Object.keys(C.modes);
const P = C.player.namePool;

test('通しプレイ：spin.zoneYears はスピンの前の state の値、最後の zone イベントの years は step のあとの state の値、再突入は1年目', () => {
  const stat = { spins: 0, zoneSpins: 0, lastYear: 0, reenter: 0, via: {} };
  for (let i = 0; i < N; i++) {
    const seed = SEED0 + i;
    const mode = MODES[i % MODES.length];
    let prev = null;
    const r = playThrough(Dopa, {
      seed,
      mode,
      kind: i % 2 ? 'pitcher' : 'batter',
      policy: i % 3 === 0 ? 'random' : 'smart',
      beforeStep: (state) => {
        prev = state.career ? state.career.zoneYears : 0;
      },
      onStep: (state, action, events) => {
        const spin = events.find((e) => e.type === 'spin');
        if (spin) {
          stat.spins++;
          assert.equal(typeof spin.zoneYears, 'number', 'seed ' + seed + ' spin.zoneYears が数でない');
          assert.equal(spin.zoneYears, prev, 'seed ' + seed + ' spin.zoneYears が前の state の zoneYears と違う');
          assert.equal(spin.zone, spin.zoneYears > 0, 'seed ' + seed + ' zone と zoneYears が食い違う');
          if (spin.zoneYears > 0) stat.zoneSpins++;
        }
        const zones = events.filter((e) => e.type === 'zone');
        if (zones.length) {
          const last = zones[zones.length - 1];
          assert.equal(last.years, state.career.zoneYears, 'seed ' + seed + ' 最後の zone の years が step のあとの state と違う');
          assert.equal(last.status === 'end', state.career.zoneYears === 0);
          stat.via[action.type] = (stat.via[action.type] || 0) + 1;
          // 同じ step の中で「終了」のあとに「突入（大当たり）」が来たら再突入。state は1年目
          const ended = zones.slice(0, -1).some((z) => z.status === 'end');
          if (ended && last.status === 'enter' && last.cause === 'jackpot') {
            stat.reenter++;
            assert.equal(state.career.zoneYears, 1, 'seed ' + seed + ' 再突入の年数');
          }
          if (spin && spin.zoneYears > 0 && last.status === 'end') stat.lastYear++;
        }
      },
    });
    assert.equal(r.state.phase, 'result');
  }
  assert.ok(stat.spins > N * 3, 'スピンの数');
  assert.ok(stat.zoneSpins > 0, 'ゾーン中のスピンがある');
  assert.ok(stat.lastYear > 0, 'ゾーン最後の年に回した場面がある');
  // ゾーンの知らせが出る道筋（Z2）：スピン・大会・進学先・チームメイト・ドラフトのどれでも起きている
  for (const a of ['spin', 'playTournament', 'chooseSchool', 'chooseTeammates', 'decideDraft']) assert.ok(stat.via[a] > 0, a + ' のあとのゾーンの知らせがない: ' + JSON.stringify(stat.via));
  assert.ok(stat.reenter > 0, '再突入（同じ年の終了→大当たりで突入）が起きていない');
});

test('おまかせの名前：名鑑20〜30人 + 入力欄の値を avoid に渡して30回続けて押す（N1・N3）。名鑑の名前も姓も、直前の姓も出ない', () => {
  const rand = makeRand(4242);
  const familyOf = (name) => P.family.filter((f) => name.startsWith(f)).sort((a, b) => b.length - a.length)[0];
  let presses = 0;
  for (let k = 0; k < Math.max(40, N / 3); k++) {
    // 名鑑：おまかせと同じ作りの名前をランダムに作る（姓が重なることもある）
    const roster = [];
    const n = 20 + (k % 11);
    for (let j = 0; j < n; j++) roster.push(rand.pick(P.family) + rand.pick(P.given));
    let input = '';
    let seed = 10000 + k * 100;
    let prevFamily = null;
    for (let t = 0; t < 30; t++) {
      const name = E.randomName(seed++, [input, ...roster]);
      presses++;
      assert.ok(E.validateName(name).ok);
      assert.ok(!roster.includes(name), '名鑑と同じ名前 ' + name);
      const fam = familyOf(name);
      assert.ok(fam, '姓が材料にない ' + name);
      const usedByRoster = roster.some((r) => familyOf(r) === fam);
      // 名鑑の姓の種類は最大でも31。80あるので、まだ使われていない姓が必ずある
      assert.ok(!usedByRoster, '名鑑で使われた姓 ' + fam + ' の名前 ' + name);
      if (prevFamily) assert.notEqual(fam, prevFamily, '直前と同じ姓 ' + name);
      prevFamily = fam;
      input = name;
    }
  }
  assert.ok(presses >= 1200);
});

test('avoid の名前の姓の判定：80の姓のどれも自分の姓に当たり、別の姓の前方（短い方）にならない', () => {
  // avoid に1つの名前だけ渡すと、同じ seed でその名前と同じ姓が出ない（姓が使われたものとして外れる）
  for (const f of P.family) {
    const name = f + P.given[0];
    for (let s = 1; s <= 3; s++) {
      const out = E.randomName(s, [name]);
      assert.ok(!out.startsWith(f), name + ' を避けても ' + f + ' から始まる名前が出た: ' + out);
    }
  }
  // 姓の前方一致の取り違えがない：どの姓も、別の姓の前方（短い方）でない
  for (const a of P.family) for (const b of P.family) if (a !== b) assert.ok(!b.startsWith(a), a + ' は ' + b + ' の前方');
});

test('avoid の決まり：並び・重複・文字列でない要素・前後の空白で結果が変わらない。全部の姓が使われても名前は違う。state に触らない', () => {
  const names = [];
  for (let i = 0; i < 12; i++) names.push(P.family[i * 3] + P.given[i * 2]);
  for (let s = 1; s <= 60; s++) {
    const base = E.randomName(s, names);
    assert.equal(E.randomName(s, [...names].reverse()), base, '並び');
    assert.equal(E.randomName(s, [...names, ...names]), base, '重複');
    assert.equal(E.randomName(s, [null, 3, undefined, {}, ...names, ['x']]), base, '文字列でない要素');
    assert.equal(E.randomName(s, names.map((x) => ' ' + x + ' ')), base, '前後の空白');
    assert.equal(E.randomName(s, [names[0]]), E.randomName(s, names[0]), '文字列1つは要素1つの配列と同じ');
  }
  // 全部の姓が使われた：名前だけ違えばよい（avoid の名前は出ない）
  const all = P.family.map((f, i) => f + P.given[i % P.given.length]);
  for (let s = 1; s <= 80; s++) {
    const out = E.randomName(s, all);
    assert.ok(E.validateName(out).ok);
    assert.ok(!all.includes(out), '全部の姓が使われたとき avoid の名前が出た ' + out);
  }
  // 全4800通りを avoid に入れたら、同じ名前でよい（例外を投げない）
  const every = [];
  for (const f of P.family) for (const g of P.given) every.push(f + g);
  assert.ok(E.validateName(E.randomName(1, every)).ok);
  // state に触らない
  const g = E.newGame({ seed: 5, now: 1000 }).state;
  const before = JSON.stringify(g);
  E.randomName(7, names);
  assert.equal(JSON.stringify(g), before);
});
