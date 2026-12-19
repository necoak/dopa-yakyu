'use strict';
// T-106：節目の抽選（src/engine/milestone.js）
// 企画書：特殊能力 ＞ 手に入れ方（ひらめき 通常15%・レア5%、貧乏校2倍、上限5つ）、克服（20%）/
//         選手作成 ＞ 成長型（中学卒業時に判明）
// 決定：D-019（ひらめきの通常とレアは独立）、D-026（克服 → ひらめき → 継承、ドラフトの前）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const R = Dopa.core.rng;
const A = Dopa.core.abilities;
const M = Dopa.core.milestone;

const entry = (id) => A.makeEntry(id, 'start', null, 0, null);
// M16（T-1601、Q4・D-186）：既定は持てる数の上限なし（null）。「5つまで」の決まりは M15 の値（maxCount 5）の config で確かめる
// （上限なしは m16-t1601.test.js）
const C5 = Dopa.createConfig({ abilities: { maxCount: 5 } });

function makePlayer(over) {
  const kind = (over && over.kind) || 'batter';
  const stats = {};
  for (const s of C.player.stats[kind]) stats[s] = 30;
  return Object.assign(
    {
      id: 'ptest0001',
      name: 'テスト',
      kind,
      position: kind === 'pitcher' ? 'pitcher' : 'short',
      pitcherStyle: kind === 'pitcher' ? 'power' : null,
      growthType: 'late',
      growthTypeRevealed: false,
      genius: false,
      initialStats: Object.assign({}, stats),
      stats,
      abilities: [],
    },
    over || {}
  );
}

function input(over) {
  return Object.assign({ player: makePlayer(), stage: 'high', year: 3, schoolType: 'public' }, over || {});
}

// n 回まわして、得た／失った能力の種類ごとの回数を数える
function tally(inp, n, seed) {
  let rng = R.create(seed);
  const t = { talent: 0, rare: 0, lost: 0, missed: 0, both: 0 };
  for (let i = 0; i < n; i++) {
    const res = M.run(inp, rng);
    rng = res.rng;
    let gotT = false;
    let gotR = false;
    for (const e of res.events) {
      if (e.type === 'abilityGained') {
        if (e.ability.kind === 'talent') gotT = true;
        if (e.ability.kind === 'rare') gotR = true;
      }
      if (e.type === 'abilityLost') t.lost++;
      if (e.type === 'abilityMissed') t.missed++;
    }
    if (gotT) t.talent++;
    if (gotR) t.rare++;
    if (gotT && gotR) t.both++;
  }
  return t;
}

test('節目：小6・中3・高3・大学4年の終わりだけ（社会人は節目でない）', () => {
  assert.deepEqual(['elementary', 'junior', 'high', 'university', 'workHigh', 'workUniv'].map((s) => M.isMilestone(s)), [true, true, true, true, false, false]);
  const rng = R.create(1);
  const inp = input({ stage: 'workHigh', schoolType: 'poor', player: makePlayer({ abilities: [entry('chokes')] }) });
  const res = M.run(inp, rng);
  assert.deepEqual(json(res.events), []);
  assert.equal(res.player, inp.player);
  assert.deepEqual(json(res.rng), json(rng));
});

test('節目：最初に milestone イベント（stage 付き）', () => {
  const res = M.run(input({ stage: 'junior' }), R.create(2));
  assert.deepEqual(json(res.events[0]), { type: 'milestone', stage: 'junior' });
});

test('ひらめき：通常15%・レア5%を独立に抽選する（D-019）', () => {
  const n = 40000;
  const t = tally(input(), n, 3);
  assertRate(t.talent, n, 0.15, '通常');
  assertRate(t.rare, n, 0.05, 'レア');
  assertRate(t.both, n, 0.15 * 0.05, '両方');
  assert.equal(t.lost, 0);
  assert.equal(t.missed, 0);
});

test('ひらめき：貧乏校では2倍（通常30%・レア10%）（D-019）', () => {
  const n = 40000;
  const t = tally(input({ schoolType: 'poor' }), n, 4);
  assertRate(t.talent, n, 0.30, '通常');
  assertRate(t.rare, n, 0.10, 'レア');
  assert.deepEqual(json(M.inspirationProbs('poor')), { talent: 0.3, rare: 0.1 });
  for (const type of ['public', 'elite', 'rising', 'kids']) assert.deepEqual(json(M.inspirationProbs(type)), { talent: 0.15, rare: 0.05 }, type);
});

test('ひらめき：得た能力の形（source: inspiration、段階と学年、from: null）と、自分の区分の才だけ', () => {
  let rng = R.create(5);
  const seen = new Set();
  for (let i = 0; i < 3000; i++) {
    const kind = i % 2 ? 'pitcher' : 'batter';
    const res = M.run(input({ player: makePlayer({ kind }), stage: 'university', year: 4, schoolType: 'poor' }), rng);
    rng = res.rng;
    for (const e of json(res.events)) {
      if (e.type !== 'abilityGained') continue;
      assert.deepEqual(Object.keys(e), ['type', 'ability', 'source', 'from']);
      assert.equal(e.source, 'inspiration');
      assert.equal(e.from, null);
      assert.deepEqual(e.ability, { id: e.ability.id, kind: A.kindOf(e.ability.id), source: 'inspiration', from: null, stage: 'university', year: 4 });
      if (e.ability.kind === 'talent') assert.ok(C.player.stats[kind].includes(A.talentStat(e.ability.id)), kind + ' の才');
      else assert.equal(e.ability.kind, 'rare');
      seen.add(e.ability.id);
    }
    assert.deepEqual(json(res.player.abilities), json(res.events.filter((e) => e.type === 'abilityGained').map((e) => e.ability)));
  }
  assert.equal(seen.size, 11 + 6, '11種の才と6種のレアが全部出る');
});

test('ひらめき：まだ持っていない能力から選ぶ（持っているものは選ばない）', () => {
  const owned = ['talent:contact', 'talent:power', 'talent:speed', 'talent:arm', 'talent:defense'].map(entry);
  // 野手の才6つのうち5つを持っている（上限5つでもある）ので、克服で空きができない限りは abilityMissed
  let rng = R.create(6);
  for (let i = 0; i < 2000; i++) {
    const res = M.run(input({ player: makePlayer({ abilities: owned }), schoolType: 'poor' }), rng);
    rng = res.rng;
    for (const e of res.events) {
      if (e.type === 'abilityMissed' && A.kindOf(e.abilityId) === 'talent') assert.equal(e.abilityId, 'talent:eye');
    }
  }
  // 4つ持っていて空きが1つ：才は残りの2種（eye、defense）からほぼ均等
  const four = ['talent:contact', 'talent:power', 'talent:speed', 'talent:arm'].map(entry);
  const counts = {};
  rng = R.create(7);
  let n = 0;
  for (let i = 0; i < 20000; i++) {
    const res = M.run(input({ player: makePlayer({ abilities: four }), schoolType: 'poor' }), rng);
    rng = res.rng;
    for (const e of res.events) {
      if (e.type === 'abilityGained' && e.ability.kind === 'talent') {
        counts[e.ability.id] = (counts[e.ability.id] || 0) + 1;
        n++;
      }
    }
  }
  assert.deepEqual(Object.keys(counts).sort(), ['talent:defense', 'talent:eye']);
  assertRate(counts['talent:eye'], n, 0.5, 'eye');
});

test('ひらめき：5つ持っていれば abilityMissed（reason: full）で、持ち物は変わらない（上限5の config。M16 の既定は上限なし）', () => {
  const five = ['practiceDemon', 'bigStage', 'talent:power', 'talent:arm', 'talent:eye'].map(entry);
  let rng = R.create(8);
  let missed = 0;
  for (let i = 0; i < 5000; i++) {
    const res = M.run(input({ player: makePlayer({ abilities: five }), schoolType: 'poor' }), rng, C5);
    rng = res.rng;
    assert.equal(res.player.abilities.length, 5);
    for (const e of json(res.events)) {
      assert.notEqual(e.type, 'abilityGained');
      if (e.type === 'abilityMissed') {
        missed++;
        assert.deepEqual(Object.keys(e), ['type', 'abilityId', 'source', 'reason'], '8節 abilityMissed の形');
        assert.equal(e.source, 'inspiration');
        assert.equal(e.reason, 'full');
        assert.ok(!five.some((a) => a.id === e.abilityId), 'まだ持っていない能力');
      }
    }
  }
  assert.ok(missed > 0);
});

test('克服：マイナス能力ごとに20%で消える（abilityLost、reason: overcome）', () => {
  const n = 30000;
  let rng = R.create(9);
  const lost = { chokes: 0, plateau: 0 };
  for (let i = 0; i < n; i++) {
    const p = makePlayer({ abilities: [entry('chokes'), entry('talent:power'), entry('plateau')] });
    const res = M.run(input({ player: p }), rng);
    rng = res.rng;
    for (const e of json(res.events)) {
      if (e.type !== 'abilityLost') continue;
      assert.deepEqual(e, { type: 'abilityLost', abilityId: e.abilityId, reason: 'overcome' });
      lost[e.abilityId]++;
      assert.ok(!A.has(res.player.abilities, e.abilityId), '持ち物から消える');
    }
    assert.ok(A.has(res.player.abilities, 'talent:power'), 'マイナス以外は消えない');
  }
  assertRate(lost.chokes, n, 0.2, '本番に弱い');
  assertRate(lost.plateau, n, 0.2, '伸び悩み');
});

test('順番：milestone → 克服 → ひらめき（通常 → レア）→ 継承（D-026）', () => {
  let rng = R.create(10);
  const rank = { milestone: 0, abilityLost: 1, talent: 2, rare: 3, inherit: 4 };
  const inherit = (player, r) => ({ player, events: [{ type: 'abilityGained', ability: entry('limitless'), source: 'inherit', from: { id: 'px', name: 'x' } }], rng: r });
  let sawAll = false;
  for (let i = 0; i < 20000; i++) {
    const p = makePlayer({ abilities: [entry('chokes'), entry('streaky')] });
    const res = M.run(input({ player: p, schoolType: 'poor', inherit }), rng);
    rng = res.rng;
    const ranks = res.events.map((e) => (e.type === 'abilityGained' ? (e.source === 'inherit' ? rank.inherit : rank[e.ability.kind]) : rank[e.type]));
    for (let k = 1; k < ranks.length; k++) assert.ok(ranks[k - 1] <= ranks[k], ranks.join(','));
    if ([0, 1, 2, 3, 4].every((x) => ranks.includes(x))) sawAll = true;
  }
  assert.ok(sawAll, '全部そろう場合がある');
});

test('克服で空いた枠に、同じ節目のひらめきで入れる（上限5の config。M16 の既定は上限なし）', () => {
  const five = ['chokes', 'bigStage', 'talent:power', 'talent:arm', 'talent:eye'].map(entry);
  let rng = R.create(11);
  let refill = 0;
  for (let i = 0; i < 20000; i++) {
    const res = M.run(input({ player: makePlayer({ abilities: five }), schoolType: 'poor' }), rng, C5);
    rng = res.rng;
    const types = res.events.map((e) => e.type);
    assert.ok(res.player.abilities.length <= C5.abilities.maxCount);
    if (types.includes('abilityLost') && types.includes('abilityGained')) refill++;
  }
  assert.ok(refill > 0);
});

test('継承の枠：inherit は最後に、ひらめきのあとの選手と乱数を受け取る', () => {
  const rng = R.create(12);
  let got = null;
  const inherit = (player, r, config) => {
    got = { player, r, config };
    return { player: Object.assign({}, player, { name: '継承済み' }), events: [{ type: 'teamTest' }], rng: R.create(999) };
  };
  const res = M.run(input({ inherit }), rng);
  assert.ok(got);
  assert.equal(got.config, C);
  assert.equal(res.player.name, '継承済み');
  assert.equal(res.events[res.events.length - 1].type, 'teamTest');
  assert.deepEqual(json(res.rng), json(R.create(999)));
  // inherit なしでも同じところまでは同じ乱数を使う
  const plain = M.run(input(), rng);
  assert.deepEqual(json(plain.rng), json(got.r));
});

test('節目の抽選：同じ乱数なら同じ結果、入力の選手と乱数を書き換えない', () => {
  const rng = R.create(13);
  const p = makePlayer({ abilities: [entry('chokes'), entry('injuryProne')] });
  const snapshot = json(p);
  const before = json(rng);
  const a = M.run(input({ player: p, schoolType: 'poor' }), rng);
  const b = M.run(input({ player: p, schoolType: 'poor' }), rng);
  assert.deepEqual(json(a), json(b));
  assert.deepEqual(json(p), snapshot);
  assert.deepEqual(json(rng), before);
});

test('成長型：中学の終わりに分かる（growthTypeRevealed）。ほかの段階やもう分かっていれば何もしない', () => {
  const p = makePlayer();
  const res = M.revealGrowthType(p, 'junior');
  assert.equal(res.player.growthTypeRevealed, true);
  assert.equal(p.growthTypeRevealed, false, '入力は変えない');
  assert.deepEqual(json(res.event), { type: 'growthTypeRevealed', growthType: 'late' });
  for (const stage of ['elementary', 'high', 'university', 'workHigh', 'workUniv']) {
    const r = M.revealGrowthType(p, stage);
    assert.equal(r.event, null, stage);
    assert.equal(r.player, p);
  }
  const again = M.revealGrowthType(res.player, 'junior');
  assert.equal(again.event, null);
});
