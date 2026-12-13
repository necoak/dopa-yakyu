'use strict';
// T-1201（M12「ゲームの仕組みの再点検」、D-112）：エンジンの部分。乱数の並びと sim の値は M11 のまま
// - spin イベントの zoneYears（Z1。docs/api.md 8節 M12）
// - randomName の avoid に文字列の配列（N1・N3。9節 M12 の決まり 1〜4 と PM の判断：集合として扱う）
// - config.player.namePool を姓80 × 名60（N2。16節 M12）
// - 同じ seed で state と乱数の並びが M11（42f093c）のエンジンと同じ（helpers/rng-digest.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { rngDigest, withM13Values } = require('./helpers/rng-digest.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const SIM = Dopa.sim;
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);

const POOL = C.player.namePool;
const FAMILY = POOL.family;
const GIVEN = POOL.given;
const ALL_NAMES = [];
for (const f of FAMILY) for (const g of GIVEN) ALL_NAMES.push(f + g);

// 名前の姓（材料の姓のうち長いものから先に当てる。どれでも始まらなければ null）
function familyOf(name, family) {
  const fam = family || FAMILY;
  const sorted = fam.slice().sort((a, b) => b.length - a.length);
  return sorted.find((f) => name.startsWith(f)) || null;
}

// 小さな決まった乱数（テストの入力を作るだけ。エンジンの乱数とは別）
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shuffled(list, seed) {
  const rand = lcg(seed);
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 名鑑20人分の名前（姓が重ならないもの。おまかせで作った名前を想定）
function roster(seed, n) {
  const fams = shuffled(FAMILY, seed).slice(0, n);
  const rand = lcg(seed + 1);
  return fams.map((f) => f + GIVEN[Math.floor(rand() * GIVEN.length)]);
}

// ===========================================================================
// spin の zoneYears（Z1）
// ===========================================================================

test('spin.zoneYears（Z1）：スピンの前の state.career.zoneYears と同じ値で、zone と食い違わない（多くの seed・3モード）', () => {
  const modes = ['normal', 'easy', 'veryEasy'];
  let spins = 0;
  const seen = new Set();
  for (let i = 0; i < 240; i++) {
    const opts = { seed: 120000 + i, mode: modes[i % 3], policy: i % 2 ? 'random' : 'smart' };
    let state = E.newGame({ seed: opts.seed, now: 0 }).state;
    for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
      const action = SIM.autoAction(state, opts);
      const before = state.career ? state.career.zoneYears : null;
      const beforeYear = state.career ? { stage: state.career.stage, year: state.career.year } : null;
      const r = E.step(state, action);
      const spinsHere = r.events.filter((e) => e.type === 'spin');
      if (action.type === 'spin') {
        assert.equal(spinsHere.length, 1);
        const ev = spinsHere[0];
        assert.ok(Number.isInteger(ev.zoneYears), 'zoneYears は整数');
        assert.ok(ev.zoneYears >= 0 && ev.zoneYears <= C.zone.maxYears, String(ev.zoneYears));
        assert.equal(ev.zoneYears, before, 'スピンの前の career.zoneYears と同じ');
        assert.equal(ev.zone, ev.zoneYears > 0, 'zone === (zoneYears > 0)');
        assert.equal(ev.stage, beforeYear.stage);
        assert.equal(ev.year, beforeYear.year);
        // その年の記録の zone とも同じ
        const rec = r.state.career.stages.find((x) => x.stage === ev.stage) || null;
        if (rec) {
          const y = rec.years.find((x) => x.year === ev.year);
          if (y) assert.equal(y.zone, ev.zoneYears > 0);
        }
        seen.add(ev.zoneYears);
        spins++;
      } else {
        assert.equal(spinsHere.length, 0);
      }
      state = r.state;
    }
    assert.equal(state.phase, 'result');
  }
  assert.ok(spins > 3000, String(spins));
  for (let y = 0; y <= C.zone.maxYears; y++) assert.ok(seen.has(y), 'zoneYears ' + y + ' が出る');
});

test('spin.zoneYears（Z1）：spin の直前の年の始めに出た zone イベントの years と同じ（ゾーンの出入りがなければ前の年の値のまま）', () => {
  let checked = 0;
  for (let i = 0; i < 120; i++) {
    const opts = { seed: 130000 + i, mode: i % 2 ? 'veryEasy' : 'easy', policy: 'smart' };
    let state = E.newGame({ seed: opts.seed, now: 0 }).state;
    let lastZoneYears = 0;
    for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
      const r = E.step(state, SIM.autoAction(state, opts));
      for (const e of r.events) {
        if (e.type === 'zone') lastZoneYears = e.years;
        if (e.type === 'spin') {
          assert.equal(e.zoneYears, lastZoneYears, 'seed ' + opts.seed);
          checked++;
        }
      }
      state = r.state;
    }
  }
  assert.ok(checked > 1000, String(checked));
});

// ===========================================================================
// 乱数の並びと state（M11 の 42f093c のエンジンと同じ）
// ===========================================================================

// 42f093c（M11。PR #8 のマージ）のエンジンで rngDigest(Dopa, Dopa.config) を回した値（T-1201 の作業で測った）。
// 要約の前に spin の zoneYears（M12 で足した項目）は除く
const M11_DIGEST = { hash: '7523e241d20d80ce022ffc57dcaf03a0eb345e534f89af10c4ac37bbccb550a7', steps: 4960, plays: 160 };

test('同じ seed で state と乱数の並び（各 step の events と rng、最後の state）が M11（42f093c）のエンジンと同じ', () => {
  // M14（T-1403、D-149 (3)）：M14 で変える値を M13 の値に戻した config で比べる
  deq(rngDigest(Dopa, withM13Values(C)), M11_DIGEST);
});

// ===========================================================================
// namePool（N2）
// ===========================================================================

const M10_FAMILY = [
  '球野', '快音寺', '白線', '塁川', '投野', '走沢', '豪原', '白球院', '芝塁', '塁島',
  '球丘', '九回堂', '汗沢', '内角', '外角', '球森', '振原', '塁田', '快投院', '剛腕寺',
  '金柵', '柵越', '好球', '夢塁', '熱球', '延長寺', '捕野', '虹球', '円陣', '鋭球',
];
const M10_GIVEN = [
  'ひかる', '歩', '薫', '渚', '遥', '真琴', '翼', '晴', '千尋', '優',
  '蓮', '大和', '颯太', '悠真', '陽翔', '湊', '樹', '健太', '大輝', '拓海',
  '陸', '隼人', '航平', '美咲', '結衣', '陽菜', 'さくら', '芽衣', '莉子', '花音',
];

test('namePool（N2）：姓80 × 名60 = 4800通り。M10 の姓30・名30 は同じ並びで前に残る。どの姓もほかの姓の頭と同じでない', () => {
  assert.equal(FAMILY.length, 80);
  assert.equal(GIVEN.length, 60);
  deq(FAMILY.slice(0, 30), M10_FAMILY);
  deq(GIVEN.slice(0, 30), M10_GIVEN);
  assert.equal(new Set(FAMILY).size, 80);
  assert.equal(new Set(GIVEN).size, 60);
  assert.equal(new Set(ALL_NAMES).size, 4800);
  for (const a of FAMILY) for (const b of FAMILY) if (a !== b) assert.ok(!b.startsWith(a), a + ' が ' + b + ' の頭と同じ');
  // 名前から姓と名がただ1通りに分かれる
  for (const name of ALL_NAMES) {
    const splits = FAMILY.filter((f) => name.startsWith(f) && GIVEN.includes(name.slice(f.length)));
    assert.equal(splits.length, 1, name);
  }
});

test('namePool（N2）：4800通りすべてが validateName を通り（整えても同じ）、姓と名で合わせて6文字以内、カタカナを使わない', () => {
  for (const name of ALL_NAMES) {
    const v = E.validateName(name);
    assert.equal(v.ok, true, name);
    assert.equal(v.name, name, name);
    assert.ok(Array.from(name).length <= 6, name);
    assert.ok(!/[゠-ヿ]/u.test(name), 'カタカナを含む: ' + name);
  }
});

// ===========================================================================
// randomName の avoid の配列（N1・N3）
// ===========================================================================

test('randomName（M12）：avoid がないときの引き方は M10 と同じ（自分専用の乱数で姓 → 名の順に1回ずつ）', () => {
  for (let seed = 0; seed < 500; seed++) {
    const r = Dopa.core.rng.stream(Dopa.core.rng.create(seed));
    const want = FAMILY[r.int(0, FAMILY.length - 1)] + GIVEN[r.int(0, GIVEN.length - 1)];
    assert.equal(E.randomName(seed), want, 'seed ' + seed);
    for (const avoid of [null, undefined, [], [5, null, {}], '', ['']]) assert.equal(E.randomName(seed, avoid), want, JSON.stringify(avoid));
  }
});

test('randomName（M12 の 1・2）：名鑑20人の名前を配列で渡すと、その名前を出さず、名鑑で使われていない姓を選ぶ', () => {
  for (let i = 0; i < 300; i++) {
    const names = roster(9000 + i, 20);
    const used = new Set(names.map((n) => familyOf(n)));
    for (const seed of [i, i * 7 + 3]) {
      const name = E.randomName(seed, names);
      assert.ok(ALL_NAMES.includes(name), name);
      assert.ok(!names.includes(name), '名鑑と同じ名前: ' + name);
      assert.ok(!used.has(familyOf(name)), '名鑑で使われた姓: ' + name);
    }
  }
});

test('randomName（M12 の 2）：使われていない姓の中から姓を引く（候補の姓が1つなら必ずその姓）', () => {
  const left = FAMILY[37];
  const names = FAMILY.filter((f) => f !== left).map((f, i) => f + GIVEN[i % GIVEN.length]);
  for (let seed = 0; seed < 200; seed++) {
    const name = E.randomName(seed, names);
    assert.equal(familyOf(name), left, name);
    // 候補を絞ってから引く：候補の数で姓、全部の名で名を引く
    const r = Dopa.core.rng.stream(Dopa.core.rng.create(seed));
    r.int(0, 0);
    assert.equal(name, left + GIVEN[r.int(0, GIVEN.length - 1)]);
  }
  // 候補が多いときも、姓は候補の中で一様に近い形でばらける
  const names2 = roster(77, 20);
  const used = new Set(names2.map((n) => familyOf(n)));
  const seen = new Set();
  for (let seed = 0; seed < 3000; seed++) seen.add(familyOf(E.randomName(seed, names2)));
  assert.equal(seen.size, FAMILY.length - used.size);
});

test('randomName（M12 の 2）：全部の姓が使われていたら姓は問わず、名前だけ違う（引いた姓のまま名の番号を進める）', () => {
  const rand = lcg(5);
  const names = FAMILY.map((f) => f + GIVEN[Math.floor(rand() * GIVEN.length)]);
  const famSeen = new Set();
  for (let seed = 0; seed < 2000; seed++) {
    const name = E.randomName(seed, names);
    assert.ok(!names.includes(name), name);
    assert.ok(ALL_NAMES.includes(name), name);
    famSeen.add(familyOf(name));
    // 決まった手順：全部の姓から引いた番号の姓で、引いた名から順に避けていない名
    const plain = E.randomName(seed);
    if (!names.includes(plain)) assert.equal(name, plain, 'seed ' + seed);
    else {
      const f = familyOf(plain);
      const g = GIVEN.indexOf(plain.slice(f.length));
      assert.equal(name, f + GIVEN[(g + 1) % GIVEN.length], 'seed ' + seed);
    }
  }
  assert.equal(famSeen.size, FAMILY.length, '全部の姓が使われていれば、どの姓も出る');
  // ある姓の名を全部使っていたら、次の姓へ
  const X = Dopa.createConfig({ player: { namePool: { family: ['甲野', '乙川'], given: ['一', '二'] } } });
  for (let seed = 0; seed < 40; seed++) {
    assert.equal(E.randomName(seed, ['甲野一', '甲野二', '乙川一'], X), '乙川二');
    assert.equal(E.randomName(seed, ['甲野二', '乙川一', '乙川二'], X), '甲野一');
  }
});

test('randomName（M12 の 1）：材料の全組み合わせが avoid にあるときだけ、avoid と同じ名前でよい（avoid なしと同じ名前）', () => {
  for (let seed = 0; seed < 100; seed++) assert.equal(E.randomName(seed, ALL_NAMES), E.randomName(seed));
  const X = Dopa.createConfig({ player: { namePool: { family: ['甲野', '乙川'], given: ['一', '二'] } } });
  for (let seed = 0; seed < 40; seed++) {
    assert.equal(E.randomName(seed, ['乙川二', '甲野一', '甲野二', '乙川一'], X), E.randomName(seed, X));
    // 1つでも空いていれば、それが出る
    for (const free of ['甲野一', '甲野二', '乙川一', '乙川二']) {
      const avoid = ['甲野一', '甲野二', '乙川一', '乙川二'].filter((n) => n !== free);
      assert.equal(E.randomName(seed, avoid, X), free);
    }
  }
});

test('randomName（M12 の 2）：姓は長いものから先に当てる。当てた姓の名前が別の姓との組み合わせでも avoid の名前は出さない', () => {
  // 「甲野一」は 甲野 + 一 と読むので、使われた姓は 甲野（甲 ではない）
  const X = Dopa.createConfig({ player: { namePool: { family: ['甲', '甲野'], given: ['一', '二'] } } });
  for (let seed = 0; seed < 40; seed++) {
    const name = E.randomName(seed, ['甲野一'], X);
    assert.ok(['甲一', '甲二'].includes(name), name);
  }
  // 甲 + 野一 と 甲野 + 一 が同じ文字列になる材料でも、avoid の名前は出さない
  const Y = Dopa.createConfig({ player: { namePool: { family: ['甲', '甲野'], given: ['野一', '一'] } } });
  for (let seed = 0; seed < 40; seed++) {
    const name = E.randomName(seed, ['甲野一'], Y);
    assert.notEqual(name, '甲野一');
    assert.equal(name, '甲一');
  }
  // どの姓でも始まらない名前は姓を数えない（avoid なしと同じ姓の候補）
  for (let seed = 0; seed < 100; seed++) assert.equal(E.randomName(seed, ['ドパ太郎', '山田花子', '  ']), E.randomName(seed));
});

test('randomName（M12・PM の判断）：avoid の配列は集合として扱う。並び・重複・前後の空白・文字列でない要素で結果を変えない', () => {
  for (let i = 0; i < 120; i++) {
    const names = roster(500 + i, 12 + (i % 15));
    const seed = 1000 + i;
    const base = E.randomName(seed, names);
    assert.equal(E.randomName(seed, names.slice().reverse()), base);
    assert.equal(E.randomName(seed, shuffled(names, i)), base);
    assert.equal(E.randomName(seed, names.concat(names)), base);
    assert.equal(E.randomName(seed, names.map((n, k) => (k % 2 ? ' ' + n + '　' : n))), base);
    assert.equal(E.randomName(seed, [1, null, undefined, {}, ['x'], true].concat(names, [NaN])), base);
  }
  // 文字列1つは要素1つの配列と同じ
  for (let seed = 0; seed < 200; seed++) {
    const prev = E.randomName(seed + 50000);
    assert.equal(E.randomName(seed, prev), E.randomName(seed, [prev]));
    assert.equal(E.randomName(seed, ' ' + prev), E.randomName(seed, [prev]));
  }
});

test('randomName（M12）：配列は config として読まない。配列でない object は config（M10 のまま）。3番目の config も読む', () => {
  const X = Dopa.createConfig({ player: { namePool: { family: ['甲野', '乙川', '丙山'], given: ['一', '二', '三'] } } });
  for (let seed = 0; seed < 60; seed++) {
    const a = E.randomName(seed, ['甲野一']);
    assert.ok(ALL_NAMES.includes(a), a);
    const b = E.randomName(seed, ['甲野一'], X);
    assert.ok(['乙川', '丙山'].includes(b.slice(0, 2)), b);
    assert.equal(E.randomName(seed, X), E.randomName(seed, null, X));
    assert.equal(E.randomName(seed, '甲野一', X), b);
  }
});

test('randomName（M12 の 3・4）：同じ seed・同じ avoid なら同じ名前。state・state.rng・渡した配列に触らない', () => {
  const names = roster(31, 20);
  const copy = names.slice();
  for (let seed = 0; seed < 300; seed++) assert.equal(E.randomName(seed, names), E.randomName(seed, names.slice()));
  assert.deepEqual(names, copy, '渡した配列は変わらない');
  for (const seed of [3, 4]) {
    const opts = { seed, mode: 'normal', policy: 'smart' };
    const run = (callNames) => {
      let state = E.newGame({ seed, now: 0 }).state;
      for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
        if (callNames) {
          const before = JSON.stringify(state);
          E.randomName(state.seed + k, names.concat(state.player ? [state.player.name] : []));
          assert.equal(JSON.stringify(state), before, '呼んでも state は変わらない');
        }
        state = E.step(state, SIM.autoAction(state, opts)).state;
      }
      return state;
    };
    deq(run(true), run(false), 'seed ' + seed);
  }
});

test('randomName（N1・N3）：名鑑20人と入力欄の値を渡して30回続けて押すと、名鑑の名前が出ず、直前と同じ姓が出ない', () => {
  for (let t = 0; t < 50; t++) {
    const names = roster(2000 + t, 20);
    const used = new Set(names.map((n) => familyOf(n)));
    let current = '';
    let prevFamily = null;
    for (let i = 0; i < 30; i++) {
      const next = E.randomName(70000 + t * 100 + i, [current].concat(names));
      assert.ok(!names.includes(next), next);
      assert.notEqual(next, current);
      const f = familyOf(next);
      assert.notEqual(f, prevFamily, '直前と同じ姓: ' + current + ' → ' + next);
      assert.ok(!used.has(f), '名鑑で使われた姓: ' + next);
      current = next;
      prevFamily = f;
    }
  }
});
