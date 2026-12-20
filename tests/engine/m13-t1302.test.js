'use strict';
// T-1302（M13、W1。GitHub Issue #9）：チームメイト選択を選びやすくする補助関数
//   Dopa.view.sortTeammates・teammateFilters・teammateFilterMatch、Dopa.engine.recommendTeammates（src/engine/teammates.js）
// 企画書：画面構成・UI ＞ 改善の反映（M13）W1
// 決定：D-121（形と決め方）、D-115（数値と乱数を変えない）
// docs/api.md 9節（recommendTeammates・RecommendResult）、10節（sortTeammates・teammateFilters・teammateFilterMatch）、
//   16節 M13（teammates.filters・filterEmpty・recommendLabel）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const V = Dopa.view;
const T = Dopa.core.teammates;
const POSITIONS = Object.keys(C.player.positions);
const TIE = 1e-9;
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

// 高卒（伸びしろ補正 +8）の通常モードの選手。総合でランクを決める：72 → S、62 → A、52 → B、42 → C、32 → D
const OVERALL_OF_RANK = { S: 72, A: 62, B: 52, C: 42, D: 32 };
function mate(id, rank, position, over) {
  const pos = position || 'short';
  const kind = C.player.positions[pos].kind;
  return makeSaved(C, Object.assign({ id, name: '先輩' + id.slice(-1), kind, position: pos, overall: OVERALL_OF_RANK[rank] }, over || {}));
}
// 自分（kind・position・abilities を読む）。abilities は識別子の配列から AbilityEntry の形にする
function self(position, abilityIds) {
  const kind = C.player.positions[position].kind;
  return {
    kind,
    position,
    pitcherStyle: kind === 'pitcher' ? 'power' : null,
    abilities: (abilityIds || []).map((id) => ({ id, kind: Dopa.core.abilities.kindOf(id, C), source: 'slot' })),
  };
}
const ids = (list) => list.map((p) => p.id);

// ---------------------------------------------------------------------------
// config（16節 M13）
// ---------------------------------------------------------------------------

test('config：teammates.filters は6区分（all・same・pitcher・catcher・infield・outfield）、filterEmpty・recommendLabel', () => {
  deq(C.teammates.filters, [
    { id: 'all', label: 'すべて' },
    { id: 'same', label: '同じ' },
    { id: 'pitcher', label: '投手', positions: ['pitcher'] },
    { id: 'catcher', label: '捕手', positions: ['catcher'] },
    { id: 'infield', label: '内野', positions: ['first', 'second', 'third', 'short'] },
    { id: 'outfield', label: '外野', positions: ['outfield'] },
  ]);
  assert.equal(C.teammates.filterEmpty, 'この守備位置の選手はいません');
  assert.equal(C.teammates.recommendLabel, 'おすすめで選ぶ');
  // 区分の positions はどれも知っている守備位置で、6区分のうち守備位置の区分で全部の守備位置をちょうど1回ずつ覆う
  const covered = C.teammates.filters.flatMap((f) => f.positions || []);
  deq(covered.slice().sort(), POSITIONS.slice().sort());
  // 参照モードでも同じ（表示だけの値）
  deq(Dopa.createConfig(Dopa.configPatches.reference).teammates.filters, C.teammates.filters);
});

// ---------------------------------------------------------------------------
// teammateFilters・teammateFilterMatch（10節）
// ---------------------------------------------------------------------------

test('teammateFilters：{ id, label } の並び（positions は渡さない）。呼ぶたびに新しい配列', () => {
  const a = V.teammateFilters();
  deq(a, C.teammates.filters.map((f) => ({ id: f.id, label: f.label })));
  assert.notEqual(a, V.teammateFilters());
  a[0].label = 'x';
  assert.equal(V.teammateFilters()[0].label, 'すべて');
  assert.equal(V.teammateFilters(Dopa.createConfig()).length, 6);
});

test('teammateFilterMatch：7つの守備位置 × 7つ × 6区分（all は常に、same は同じ守備位置、ほかは区分の守備位置）', () => {
  const infield = ['first', 'second', 'third', 'short'];
  for (const mine of POSITIONS) {
    for (const theirs of POSITIONS) {
      const me = self(mine);
      const p = mate('pf1', 'A', theirs);
      assert.equal(V.teammateFilterMatch(me, p, 'all'), true);
      assert.equal(V.teammateFilterMatch(me, p, 'same'), mine === theirs, mine + ' × ' + theirs);
      assert.equal(V.teammateFilterMatch(me, p, 'pitcher'), theirs === 'pitcher');
      assert.equal(V.teammateFilterMatch(me, p, 'catcher'), theirs === 'catcher');
      assert.equal(V.teammateFilterMatch(me, p, 'infield'), infield.includes(theirs));
      assert.equal(V.teammateFilterMatch(me, p, 'outfield'), theirs === 'outfield');
    }
  }
});

test('teammateFilterMatch：投手どうしは速球派・技巧派でも same', () => {
  for (const mine of ['power', 'finesse']) {
    for (const theirs of ['power', 'finesse']) {
      const me = Object.assign(self('pitcher'), { pitcherStyle: mine });
      assert.equal(V.teammateFilterMatch(me, mate('pf1', 'S', 'pitcher', { pitcherStyle: theirs }), 'same'), true);
    }
  }
});

test('teammateFilterMatch：知らない区分は all として扱う（常に true）', () => {
  const me = self('short');
  for (const theirs of POSITIONS) {
    const p = mate('pf1', 'B', theirs);
    for (const id of ['unknown', '', undefined, null, 3, 'ALL', 'Same', 'toString', '__proto__']) {
      assert.equal(V.teammateFilterMatch(me, p, id), true, String(id) + ' / ' + theirs);
    }
  }
});

test('teammateFilterMatch：same は自分が読めなければ teammateMatch と同じく Error', () => {
  assert.throws(() => V.teammateFilterMatch(null, mate('pf1', 'A'), 'same'));
  assert.throws(() => V.teammateFilterMatch({ kind: 'batter' }, mate('pf1', 'A'), 'same'));
});

test('teammateFilterMatch：絞り込んだ結果が0人になる区分がある（名鑑が全員野手で「投手」）', () => {
  const me = self('short');
  const roster = ['catcher', 'short', 'outfield'].map((pos, i) => mate('pz' + i, 'B', pos));
  assert.equal(roster.filter((p) => V.teammateFilterMatch(me, p, 'pitcher')).length, 0);
  assert.equal(roster.filter((p) => V.teammateFilterMatch(me, p, 'all')).length, 3);
});

// ---------------------------------------------------------------------------
// sortTeammates（10節）
// ---------------------------------------------------------------------------

test('sortTeammates：相性のあとのボーナスの大きい順（評価の順と違う並びになる例）', () => {
  const me = self('short');
  const roster = [
    mate('ps1', 'S', 'pitcher', { createdAt: 1 }), // 5% × 0.5 = 2.5%
    mate('ps2', 'B', 'short', { createdAt: 2 }), // 3% × 1.5 = 4.5%
    mate('ps3', 'A', 'catcher', { createdAt: 3 }), // 4% × 0.75 = 3%
    mate('ps4', 'C', 'short', { createdAt: 4 }), // 2% × 1.5 = 3%（ps3 と同じ → 評価の高い ps3 が前）
  ];
  deq(ids(V.sortTeammates(me, roster)), ['ps2', 'ps3', 'ps4', 'ps1']);
  // 評価の順（名鑑の sortPlayers）とは違う
  deq(ids(V.sortPlayers(roster, 'eval')), ['ps1', 'ps3', 'ps2', 'ps4']);
});

test('sortTeammates：ボーナスが同じなら評価の高い順、それも同じなら新しい順、それも同じなら元の並び', () => {
  const me = self('short');
  const roster = [
    mate('pt1', 'A', 'short', { overall: 62, createdAt: 10 }), // 6%、score 70
    mate('pt2', 'A', 'short', { overall: 63, createdAt: 5 }), // 6%、score 71
    mate('pt3', 'A', 'short', { overall: 62, createdAt: 20 }), // 6%、score 70、新しい
    mate('pt4', 'A', 'short', { overall: 62, createdAt: 10 }), // pt1 と全部同じ → 元の並びで pt1 の後
    mate('pt5', 'C', 'short', { overall: 42, createdAt: 99, abilities: ['reliableSenior'] }), // (2%+2%)×1.5 = 6%、score 50
  ];
  deq(ids(V.sortTeammates(me, roster)), ['pt2', 'pt3', 'pt1', 'pt4', 'pt5']);
});

test('sortTeammates：「同じ値」は差が 1e-9 未満（ボーナスの差 5e-10 は同じ、2e-9 は違う）', () => {
  const me = self('short');
  const roster = [mate('pe1', 'B', 'short', { createdAt: 2 }), mate('pe2', 'A', 'short', { createdAt: 1 })];
  // B を A より 5e-10 だけ大きくする（相性 1.5 倍のあとで 7.5e-10）→ 同じ値 → 評価の高い A が前
  const near = Dopa.createConfig({ teammates: { bonusByRank: { B: 0.04 + 5e-10 / 1.5 } } });
  deq(ids(V.sortTeammates(me, roster, near)), ['pe2', 'pe1']);
  // 2e-9（1.5 倍で 3e-9）なら違う値 → ボーナスの大きい B が前
  const far = Dopa.createConfig({ teammates: { bonusByRank: { B: 0.04 + 2e-9 } } });
  deq(ids(V.sortTeammates(me, roster, far)), ['pe1', 'pe2']);
  // 評価の差も 1e-9 未満は同じ → 新しい順
  // （総合 63 は A の帯の中。62 − ε だとランクの境目をまたぐので避ける）
  const roster2 = [mate('pe3', 'A', 'short', { overall: 63, createdAt: 1 }), mate('pe4', 'A', 'short', { overall: 63 - 5e-10, createdAt: 2 })];
  deq(ids(V.sortTeammates(me, roster2)), ['pe4', 'pe3']);
  const roster3 = [mate('pe3', 'A', 'short', { overall: 63, createdAt: 1 }), mate('pe4', 'A', 'short', { overall: 63 - 2e-9, createdAt: 2 })];
  deq(ids(V.sortTeammates(me, roster3)), ['pe3', 'pe4']);
});

test('sortTeammates：入力の配列を書き換えない（凍らせた入力でも動く）・新しい配列・空と省略', () => {
  const me = deepFreeze(self('pitcher'));
  const roster = deepFreeze([mate('pa1', 'D', 'pitcher'), mate('pa2', 'S', 'pitcher'), mate('pa3', 'A', 'outfield')]);
  const before = JSON.stringify(roster);
  const out = V.sortTeammates(me, roster);
  assert.equal(JSON.stringify(roster), before);
  assert.notEqual(out, roster);
  deq(ids(out), ['pa2', 'pa3', 'pa1']); // S 同じ 7.5% ＞ A 投手と野手 2% ＞ D 同じ 1.5%
});

test('sortTeammates：自分が読めなければ Error、空の名鑑は空', () => {
  assert.throws(() => V.sortTeammates(null, [mate('pa1', 'A')]));
  assert.throws(() => V.sortTeammates({ position: 'short' }, []));
  deq(V.sortTeammates(self('short'), []), []);
  deq(V.sortTeammates(self('short'), undefined), []);
});

test('sortTeammates：接待・超接待の選手は伸びしろ補正なしの評価で並ぶ（teammateEval と同じ score）', () => {
  const me = self('short');
  const roster = [
    mate('pm1', 'A', 'short', { overall: 64, mode: 'easy', createdAt: 1 }), // score 64 → B（3% × 1.5）
    mate('pm2', 'A', 'short', { overall: 60, mode: 'normal', createdAt: 2 }), // score 68 → A（4% × 1.5）
  ];
  deq(ids(V.sortTeammates(me, roster)), ['pm2', 'pm1']);
});

// ---------------------------------------------------------------------------
// recommendTeammates（9節）
// ---------------------------------------------------------------------------

// 名鑑を作る小さな乱数（テストの中だけ。エンジンの乱数は使わない）
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const ABILITY_POOL = [
  'reliableSenior',
  'practiceDemon',
  'bigStage',
  'scoutFavorite',
  'zoneBody',
  'injuryProne',
  'chokes',
  'talent:power',
  'talent:speed',
  'talent:velocity',
  'talent:control',
  'talent:eye',
  'unknownAbility',
];
const OVERALLS = [32, 42, 52, 62, 72, 45.5, 58.25, 66, 70];
const MODES = ['normal', 'normal', 'easy', 'veryEasy'];
const ROUTES = ['high', 'university', 'workHigh', 'workUniv'];

function randomRoster(rand, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const pos = POSITIONS[Math.floor(rand() * POSITIONS.length)];
    const abilities = [];
    const k = Math.floor(rand() * 4);
    for (let j = 0; j < k; j++) {
      const id = ABILITY_POOL[Math.floor(rand() * ABILITY_POOL.length)];
      if (!abilities.includes(id)) abilities.push(id);
    }
    const route = ROUTES[Math.floor(rand() * ROUTES.length)];
    out.push(
      mate('pr' + String(i).padStart(2, '0'), 'B', pos, {
        overall: OVERALLS[Math.floor(rand() * OVERALLS.length)],
        mode: MODES[Math.floor(rand() * MODES.length)],
        route,
        potentialAdjust: C.teammates.potentialAdjust[route],
        abilities,
        createdAt: Math.floor(rand() * 5),
      }),
    );
  }
  return out;
}
function randomSelf(rand) {
  const pos = POSITIONS[Math.floor(rand() * POSITIONS.length)];
  const own = [];
  for (const id of ['talent:power', 'talent:velocity', 'bigStage', 'reliableSenior']) if (rand() < 0.3) own.push(id);
  return self(pos, own);
}

// 総当たりの答え（0〜max 人の部分集合を人数ごとの入れ子のループで全部作り、公開の関数だけで値を出して、
// 全部を D-121 の4段で並べ替えた先頭を取る）。継承の数は各人 min(候補の数, inherit.maxPerTeammate) の和
// （2026-12-09 の PO 判断）
function bruteForce(me, roster, max) {
  const seen = new Set();
  const pool = roster.filter((p) => p && typeof p === 'object' && !seen.has(p.id) && seen.add(p.id));
  const order = V.sortTeammates(me, pool);
  const n = order.length;
  const cands = [];
  const subsets = [[]];
  if (max >= 1) for (let a = 0; a < n; a++) subsets.push([a]);
  if (max >= 2) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) subsets.push([a, b]);
  if (max >= 3) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) subsets.push([a, b, c]);
  for (const idx of subsets) {
    const members = idx.map((k) => order[k]);
    cands.push({
      idx,
      ids: members.map((p) => p.id),
      total: E.teammateBonusTotalFor(me, members),
      inheritCount: members.reduce((a, p) => a + Math.min(T.inheritCandidates(me, p).length, C.teammates.inherit.maxPerTeammate), 0),
      evalSum: members.reduce((a, p) => a + E.teammateEval(p).score, 0),
    });
  }
  const lex = (a, b) => {
    for (let k = 0; k < Math.min(a.length, b.length); k++) if (a[k] !== b[k]) return a[k] - b[k];
    return a.length - b.length;
  };
  cands.sort((a, b) => {
    if (Math.abs(a.total - b.total) >= TIE) return b.total - a.total;
    if (a.inheritCount !== b.inheritCount) return b.inheritCount - a.inheritCount;
    if (Math.abs(a.evalSum - b.evalSum) >= TIE) return b.evalSum - a.evalSum;
    return lex(a.idx, b.idx);
  });
  return { best: cands[0], count: cands.length };
}

function sameResult(got, want, label) {
  deq(got.ids, want.ids, label + ' ids');
  assert.ok(Math.abs(got.total - want.total) < 1e-12, label + ' total');
  assert.equal(got.inheritCount, want.inheritCount, label + ' inheritCount');
  assert.ok(Math.abs(got.evalSum - want.evalSum) < 1e-9, label + ' evalSum');
}

test('recommendTeammates：戻り値の形 { ids, total, inheritCount, evalSum }', () => {
  const r = E.recommendTeammates(self('short'), [mate('pk1', 'A', 'short')]);
  deq(Object.keys(r).sort(), ['evalSum', 'ids', 'inheritCount', 'total']);
  deq(r.ids, ['pk1']);
});

test('recommendTeammates：名鑑が20人のとき、全部の組み合わせ（1,351通り）を試した総当たりの答えと同じ（300通りの名鑑）', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const rand = lcg(seed * 7919);
    const me = randomSelf(rand);
    const roster = randomRoster(rand, 20);
    const { best, count } = bruteForce(me, roster, 3);
    assert.equal(count, 1 + 20 + 190 + 1140);
    sameResult(E.recommendTeammates(me, roster), best, 'seed ' + seed);
  }
});

test('recommendTeammates：人数がいろいろ（0〜12人）・max 0〜3 でも総当たりの答えと同じ', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const rand = lcg(seed * 104729 + 3);
    const me = randomSelf(rand);
    const n = seed % 13;
    const roster = randomRoster(rand, n);
    for (let max = 0; max <= 3; max++) {
      const { best } = bruteForce(me, roster, max);
      sameResult(E.recommendTeammates(me, roster, max), best, 'seed ' + seed + ' n ' + n + ' max ' + max);
    }
  }
});

test('recommendTeammates：選んだ組み合わせの total は teammateBonusTotalFor と同じ値、ids は sortTeammates の並び', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const rand = lcg(seed * 31 + 17);
    const me = randomSelf(rand);
    const roster = randomRoster(rand, 1 + (seed % 20));
    const r = E.recommendTeammates(me, roster);
    const chosen = r.ids.map((id) => roster.find((p) => p.id === id));
    assert.equal(r.total, E.teammateBonusTotalFor(me, chosen), 'seed ' + seed);
    const order = ids(V.sortTeammates(me, roster));
    deq(r.ids, order.filter((id) => r.ids.includes(id)), 'seed ' + seed);
    assert.ok(r.ids.length <= C.teammates.maxCount);
    // chooseTeammates に渡せる（重複なし・3人まで）
    assert.equal(new Set(r.ids).size, r.ids.length);
  }
});

test('recommendTeammates：空の名鑑・max 0 は ids: []（合計 0）', () => {
  const empty = { ids: [], total: 0, inheritCount: 0, evalSum: 0 };
  deq(E.recommendTeammates(self('short'), []), empty);
  deq(E.recommendTeammates(self('short'), undefined), empty);
  deq(E.recommendTeammates(self('short'), null), empty);
  deq(E.recommendTeammates(self('short'), [mate('pk1', 'S', 'short')], 0), empty);
});

test('recommendTeammates：1人・2人の名鑑は全員（足すほど合計が増える）', () => {
  const me = self('catcher');
  deq(E.recommendTeammates(me, [mate('pk1', 'D', 'pitcher')]).ids, ['pk1']);
  const r = E.recommendTeammates(me, [mate('pk1', 'D', 'pitcher'), mate('pk2', 'A', 'catcher')]);
  deq(r.ids, ['pk2', 'pk1']);
  assert.ok(Math.abs(r.total - (0.06 + 0.005)) < 1e-12);
});

test('recommendTeammates：max は 0〜maxCount に収める（省く・大きすぎ・負・小数・数でない）', () => {
  const me = self('short');
  const roster = ['S', 'A', 'B', 'C', 'D'].map((r, i) => mate('pq' + i, r, 'catcher'));
  assert.equal(E.recommendTeammates(me, roster).ids.length, 3);
  assert.equal(E.recommendTeammates(me, roster, 9).ids.length, 3);
  assert.equal(E.recommendTeammates(me, roster, 2).ids.length, 2);
  assert.equal(E.recommendTeammates(me, roster, 2.9).ids.length, 2);
  assert.equal(E.recommendTeammates(me, roster, 1).ids.length, 1);
  assert.equal(E.recommendTeammates(me, roster, -1).ids.length, 0);
  assert.equal(E.recommendTeammates(me, roster, NaN).ids.length, 3);
  assert.equal(E.recommendTeammates(me, roster, '2').ids.length, 3);
  deq(E.recommendTeammates(me, roster, 2).ids, ['pq0', 'pq1']);
});

test('recommendTeammates：3番目の引数が object なら config として読む', () => {
  const me = self('short');
  const roster = [mate('pc1', 'A', 'short'), mate('pc2', 'B', 'short'), mate('pc3', 'C', 'short')];
  const cfg2 = Dopa.createConfig({ teammates: { maxCount: 2 } });
  deq(E.recommendTeammates(me, roster, cfg2).ids, ['pc1', 'pc2']);
  deq(E.recommendTeammates(me, roster, undefined, cfg2).ids, ['pc1', 'pc2']);
  deq(E.recommendTeammates(me, roster, 1, cfg2).ids, ['pc1']);
});

test('recommendTeammates：同じ id は最初の1人だけ、object でない要素は無視', () => {
  const me = self('short');
  const first = mate('pd1', 'D', 'pitcher'); // 0.5%
  const dup = mate('pd1', 'S', 'short'); // 同じ id の2人目（7.5%）は使わない
  const roster = [first, null, 3, 'pd9', dup, mate('pd2', 'B', 'short'), [], undefined];
  const r = E.recommendTeammates(me, roster);
  deq(r.ids, ['pd2', 'pd1']);
  assert.ok(Math.abs(r.total - (0.045 + 0.005)) < 1e-12);
  // 同じ id が2回入らない
  assert.equal(new Set(r.ids).size, r.ids.length);
});

test('recommendTeammates：合計が上限で切れるときは、切ったあとの値で比べる（継承の数 → 評価の和で決まる）', () => {
  const me = self('short');
  // M16（T-1601、D-184）：既定は上限なし（null）なので、M15 の値（上限 0.15）の config で確かめる（上限なしは m16-t1601）
  const M15 = Dopa.createConfig({ teammates: { bonusCap: 0.15 } });
  // 同じポジションの S（7.5%）2人で 15% に届く。3人目を足しても 15% のまま
  const roster = [
    mate('pu1', 'S', 'short', { createdAt: 3 }),
    mate('pu2', 'S', 'short', { createdAt: 2 }),
    mate('pu3', 'D', 'pitcher', { createdAt: 1, abilities: ['bigStage'] }), // 0.5%、継承の候補1つ
    mate('pu4', 'C', 'catcher', { createdAt: 0 }), // 1.5%、候補なし。評価は pu3 より上
  ];
  const r = E.recommendTeammates(me, roster, M15);
  assert.equal(r.total, M15.teammates.bonusCap);
  // 合計は {pu1,pu2,*} どれも 15% → 継承の数が多い pu3 を含む組み合わせ
  deq(r.ids, ['pu1', 'pu2', 'pu3']);
  assert.equal(r.inheritCount, 1);
  // 継承がなければ評価の和の高い pu4
  const plain = roster.map((p) => Object.assign({}, p, { abilities: [] }));
  deq(E.recommendTeammates(me, plain, M15).ids, ['pu1', 'pu2', 'pu4']);
  // 上限で切る前の和（15% + 1.5%）は使わない：上限を超える組み合わせと、ちょうど上限の組み合わせは同じ合計
  const r2 = E.recommendTeammates(me, [mate('pv1', 'S', 'short'), mate('pv2', 'S', 'short', { abilities: ['reliableSenior'] })], 2, M15);
  assert.equal(r2.total, M15.teammates.bonusCap);
  // M16（上限なし）：切らない合計がいちばん大きい pu1・pu2・pu4（7.5 + 7.5 + 1.5 = 16.5%）
  const r3 = E.recommendTeammates(me, roster);
  deq(r3.ids, ['pu1', 'pu2', 'pu4']);
  assert.ok(Math.abs(r3.total - 0.165) < 1e-12, String(r3.total));
});

test('recommendTeammates：合計が同じなら、受け継げる特殊能力の数（1人あたり maxPerTeammate まで）の和が多い組み合わせ（評価の和より先）', () => {
  const me = self('short', ['bigStage']);
  const roster = [
    mate('pi1', 'A', 'catcher', { overall: 66, createdAt: 3 }), // 3%、score 74、候補なし
    mate('pi2', 'A', 'outfield', { overall: 62, createdAt: 2, abilities: ['practiceDemon', 'zoneBody'] }), // 3%、候補2
    mate('pi3', 'C', 'short', { overall: 42, createdAt: 1, abilities: ['bigStage', 'injuryProne', 'talent:velocity', 'unknownAbility'] }), // 3%、候補0（持っている・マイナス・投手の才・知らない）
  ];
  const r = E.recommendTeammates(me, roster, 1);
  deq(r.ids, ['pi2']);
  assert.equal(r.inheritCount, 1); // 候補2つでも1人から受け継ぐのは1つまで

  // 候補の数え方は inheritCandidates と同じ（野手の才は数える）
  const withTalent = roster.slice(0, 2).concat(mate('pi4', 'C', 'short', { overall: 42, abilities: ['talent:power', 'talent:speed', 'chokes'] }));
  deq(E.recommendTeammates(me, withTalent, 1).ids, ['pi2']); // 1 対 1 → 評価の和の高い pi2（62+8 ＞ 42+8）
  assert.equal(E.recommendTeammates(me, withTalent, 1).inheritCount, 1);
});

test('recommendTeammates：人をまたいだ同じ特殊能力の重なりは除かずに数える', () => {
  const me = self('short');
  const roster = [mate('po1', 'A', 'short', { abilities: ['bigStage'] }), mate('po2', 'A', 'short', { abilities: ['bigStage'] })];
  assert.equal(E.recommendTeammates(me, roster).inheritCount, 2);
});

test('recommendTeammates：自分の abilities がなくても何も持っていない扱いで数える', () => {
  const me = { kind: 'batter', position: 'short' };
  const roster = [mate('pn1', 'A', 'short', { abilities: ['bigStage', 'talent:power'] })];
  assert.equal(E.recommendTeammates(me, roster).inheritCount, 1); // 候補2つ → 1人あたりの上限1
  // 持っている扱いなら候補0（何も持っていない扱いだから数えた、の確認）
  assert.equal(E.recommendTeammates(self('short', ['bigStage', 'talent:power']), roster).inheritCount, 0);
});

test('recommendTeammates：継承の数は1人あたり min(候補の数, inherit.maxPerTeammate) の和（候補3つの1人より、候補1つの2人が上）', () => {
  assert.equal(C.teammates.inherit.maxPerTeammate, 1);
  const me = self('short');
  // 上限をごく小さくして、1人以上のどの組み合わせも合計を同じ（上限）にする
  const cap = Dopa.createConfig({ teammates: { bonusCap: 0.001 } });
  const roster = [
    mate('pw1', 'D', 'catcher', { createdAt: 3, abilities: ['bigStage', 'practiceDemon', 'zoneBody'] }), // 候補3、評価いちばん下
    mate('pw2', 'B', 'catcher', { createdAt: 2, abilities: ['scoutFavorite'] }), // 候補1
    mate('pw3', 'B', 'catcher', { createdAt: 1, abilities: ['bigStage'] }), // 候補1
  ];
  for (const p of roster) assert.equal(E.teammateBonusTotalFor(me, [p], cap), 0.001);
  // 候補3つの1人（効き目 1）より、候補1つの2人（1 + 1 = 2）が上。
  // 候補の数をそのまま足すと {pw1} は 3・{pw1,pw2} は 4 になり、pw1 を含む組み合わせが選ばれてしまう
  const r2 = E.recommendTeammates(me, roster, 2, cap);
  deq(r2.ids, ['pw2', 'pw3']);
  assert.equal(r2.inheritCount, 2);
  // 2人の組み合わせはどれも継承の数 2 で同じ → 評価の和の高い {pw2,pw3}
  // 1人だけなら、候補3つの pw1 も候補1つの pw2 も 1 → 評価の高い pw2
  const r1 = E.recommendTeammates(me, roster, 1, cap);
  deq(r1.ids, ['pw2']);
  assert.equal(r1.inheritCount, 1);
  // 3人なら全員（1 + 1 + 1）
  const r3 = E.recommendTeammates(me, roster, 3, cap);
  deq(r3.ids, ['pw2', 'pw3', 'pw1']);
  assert.equal(r3.inheritCount, 3);
});

test('recommendTeammates：1人あたりの上限は config の teammates.inherit.maxPerTeammate を読む', () => {
  const me = self('short');
  const roster = [
    mate('pz1', 'D', 'catcher', { createdAt: 3, abilities: ['bigStage', 'practiceDemon', 'zoneBody'] }), // 候補3
    mate('pz2', 'B', 'catcher', { createdAt: 2, abilities: ['scoutFavorite'] }), // 候補1
    mate('pz3', 'B', 'catcher', { createdAt: 1, abilities: ['bigStage'] }), // 候補1
  ];
  // 上限 2：{pz1} は 2、{pz2,pz3} も 2 → 同じなので人数によらず評価の和（B+B ＞ D）。{pz1,pz2} は 3 で最も多い
  const two = Dopa.createConfig({ teammates: { bonusCap: 0.001, inherit: { maxPerTeammate: 2 } } });
  const r = E.recommendTeammates(me, roster, 2, two);
  deq(r.ids, ['pz2', 'pz1']);
  assert.equal(r.inheritCount, 3);
  // 上限 3：候補の数をそのまま足すのと同じ（{pz1,pz2} は 4）
  const three = Dopa.createConfig({ teammates: { bonusCap: 0.001, inherit: { maxPerTeammate: 3 } } });
  assert.equal(E.recommendTeammates(me, roster, 2, three).inheritCount, 4);
  // 上限 0：継承の数は数えない（評価の和だけで決まる）
  const zero = Dopa.createConfig({ teammates: { bonusCap: 0.001, inherit: { maxPerTeammate: 0 } } });
  const r0 = E.recommendTeammates(me, roster, 2, zero);
  deq(r0.ids, ['pz2', 'pz3']);
  assert.equal(r0.inheritCount, 0);
});

test('recommendTeammates：合計・継承の数・評価の和が同じなら、並びの前の選手を含む組み合わせ（辞書順）', () => {
  const me = self('short');
  // 全員まったく同じ値。並びは新しい順 → 元の並び
  const roster = [0, 1, 2, 3, 4].map((i) => mate('pl' + i, 'B', 'catcher', { createdAt: i % 2 }));
  // 並び：createdAt 1 の pl1・pl3 → createdAt 0 の pl0・pl2・pl4
  deq(ids(V.sortTeammates(me, roster)), ['pl1', 'pl3', 'pl0', 'pl2', 'pl4']);
  deq(E.recommendTeammates(me, roster).ids, ['pl1', 'pl3', 'pl0']);
  deq(E.recommendTeammates(me, roster, 1).ids, ['pl1']);
});

test('recommendTeammates：合計の「同じ」は差が 1e-9 未満（それより小さい差は継承の数で決まる）', () => {
  const me = self('short');
  const roster = [mate('pg1', 'B', 'short'), mate('pg2', 'A', 'short', { abilities: ['bigStage'] })];
  // B を A より 5e-10 だけ大きく（相性のあとで 7.5e-10）→ 合計は同じ → 継承の数の多い A
  const near = Dopa.createConfig({ teammates: { bonusByRank: { B: 0.04 + 5e-10 / 1.5 } } });
  deq(E.recommendTeammates(me, roster, 1, near).ids, ['pg2']);
  // 2e-9 なら B のほうが合計が大きい
  const far = Dopa.createConfig({ teammates: { bonusByRank: { B: 0.04 + 2e-9 } } });
  deq(E.recommendTeammates(me, roster, 1, far).ids, ['pg1']);
});

test('recommendTeammates：小数の誤差で合計がわずかにずれた組み合わせも同じ合計として扱う（継承の数で決まる）', () => {
  const me = self('short');
  // 相性のあとのボーナス：pf1 A+頼れる先輩 同じ 9%、pf2 S 同じ 7.5%（0.07500000000000001）、
  //   pf3 S 違う守備位置 3.75%（0.037500000000000006）、pf4 B 違う守備位置 2.25%
  const roster = [
    mate('pf1', 'A', 'short', { createdAt: 4, abilities: ['reliableSenior'] }), // 継承の候補1
    mate('pf2', 'S', 'short', { createdAt: 3 }),
    mate('pf3', 'S', 'catcher', { createdAt: 2 }),
    mate('pf4', 'B', 'catcher', { createdAt: 1, abilities: ['bigStage'] }), // 継承の候補1
  ];
  // 上限を 11.25% にすると、{pf1,pf2}・{pf1,pf3}・{pf2,pf3} は 0.1125 ちょうど、
  // {pf1,pf4} は 0.09 + 0.0225 = 0.11249999999999999（差 1e-17）。これも同じ合計として扱い、継承の数（2）で選ぶ
  const cap = Dopa.createConfig({ teammates: { bonusCap: 0.1125 } });
  assert.notEqual(E.teammateBonusTotalFor(me, [roster[0], roster[3]], cap), 0.1125);
  const r = E.recommendTeammates(me, roster, 2, cap);
  deq(r.ids, ['pf1', 'pf4']);
  assert.equal(r.inheritCount, 2);
  assert.equal(r.total, E.teammateBonusTotalFor(me, [roster[0], roster[3]], cap));
});

test('recommendTeammates：自分が読めなければ teammateMatch と同じく Error（名鑑が空でも）', () => {
  assert.throws(() => E.recommendTeammates(null, []));
  assert.throws(() => E.recommendTeammates({ kind: 'batter' }, [mate('pk1', 'A')]));
  assert.throws(() => E.recommendTeammates({ position: 'short' }, []));
});

// ---------------------------------------------------------------------------
// 乱数を引かない・state に触らない・保存の形を変えない（D-115）
// ---------------------------------------------------------------------------

// newGame → モード → 選手作成まで進めた state（phase: 'teammates'）
function teammatesState(seed, position) {
  let s = E.newGame({ seed }).state;
  s = E.step(s, { type: 'chooseMode', mode: 'normal' }).state;
  return E.step(s, { type: 'createPlayer', name: 'ドパ太郎', position }).state;
}

test('乱数を引かない：4つの関数の間、エンジンの乱数の関数が1回も呼ばれない', () => {
  const R = Dopa.core.rng;
  const names = ['create', 'stream', 'float'];
  const orig = {};
  let calls = 0;
  for (const k of names) {
    orig[k] = R[k];
    R[k] = function () {
      calls++;
      return orig[k].apply(this, arguments);
    };
  }
  try {
    const rand = lcg(5);
    const me = randomSelf(rand);
    const roster = randomRoster(rand, 20);
    V.sortTeammates(me, roster);
    V.teammateFilters();
    for (const f of ['all', 'same', 'pitcher', 'catcher', 'infield', 'outfield', 'x']) roster.forEach((p) => V.teammateFilterMatch(me, p, f));
    E.recommendTeammates(me, roster);
    E.recommendTeammates(me, roster, 2);
  } finally {
    for (const k of names) R[k] = orig[k];
  }
  assert.equal(calls, 0);
});

test('state に触らない：凍らせた state.player と名鑑で呼んでも変わらず、そのあとの chooseTeammates と乱数の並びも同じ', () => {
  const rand = lcg(11);
  const roster = randomRoster(rand, 20);
  const base = teammatesState(4242, 'short');
  const frozen = deepFreeze(JSON.parse(JSON.stringify(base)));
  const frozenRoster = deepFreeze(JSON.parse(JSON.stringify(roster)));
  const before = JSON.stringify(frozen);
  const r = E.recommendTeammates(frozen.player, frozenRoster);
  V.sortTeammates(frozen.player, frozenRoster);
  frozenRoster.forEach((p) => V.teammateFilterMatch(frozen.player, p, 'same'));
  assert.equal(JSON.stringify(frozen), before);
  // おすすめの ids をそのまま chooseTeammates に渡せる。呼ばなかったときと同じ結果になる
  const chosen = r.ids.map((id) => roster.find((p) => p.id === id));
  const a = E.step(base, { type: 'chooseTeammates', teammates: chosen });
  const b = E.step(teammatesState(4242, 'short'), { type: 'chooseTeammates', teammates: chosen });
  deq(a, b);
  assert.equal(a.state.teammateBonus, r.total);
});

test('公開名：Dopa.engine.recommendTeammates、Dopa.view.sortTeammates・teammateFilters・teammateFilterMatch。名鑑の sortPlayers は変わらない', () => {
  assert.equal(typeof E.recommendTeammates, 'function');
  assert.equal(typeof V.sortTeammates, 'function');
  assert.equal(typeof V.teammateFilters, 'function');
  assert.equal(typeof V.teammateFilterMatch, 'function');
  assert.ok(Object.isFrozen(E) && Object.isFrozen(V));
  // sortPlayers の by は増やしていない（知らない by は新しい順）
  const roster = [mate('pw1', 'S', 'short', { createdAt: 1 }), mate('pw2', 'D', 'short', { createdAt: 2 })];
  deq(ids(V.sortPlayers(roster, 'eval')), ['pw1', 'pw2']);
  deq(ids(V.sortPlayers(roster, 'bonus')), ids(V.sortPlayers(roster, 'new')));
});
