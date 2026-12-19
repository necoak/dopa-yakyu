'use strict';
// T-101：選手作成（src/engine/player.js、src/engine/abilities.js）
// 企画書：選手作成 ＞ プレイヤーが決めるもの、初期能力、成長型、天才型、最初から持つ特殊能力（D-019）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, assertNear, json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const R = Dopa.core.rng;
const P = Dopa.core.player;
const A = Dopa.core.abilities;

const POSITIONS = Object.keys(C.player.positions);

// seed から n 人を続けて作る（1つの乱数の並びで）
function makeMany(n, opts, seed) {
  let rng = R.create(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const position = opts.position || POSITIONS[i % POSITIONS.length];
    const res = P.create({ name: 'テスト', position, mode: opts.mode || 'normal', id: 'p' + i }, rng);
    rng = res.rng;
    out.push(res);
  }
  return out;
}

test('選手作成：同じシードなら同じ選手（ID・能力・成長型・天才型・特殊能力）', () => {
  for (const position of POSITIONS) {
    const a = P.create({ name: 'ドパ太郎', position, mode: 'normal' }, R.create(42));
    const b = P.create({ name: 'ドパ太郎', position, mode: 'normal' }, R.create(42));
    assert.equal(JSON.stringify(a), JSON.stringify(b), position);
  }
  const x = P.create({ name: 'ドパ太郎', position: 'short', mode: 'normal' }, R.create(1));
  const y = P.create({ name: 'ドパ太郎', position: 'short', mode: 'normal' }, R.create(2));
  assert.notEqual(JSON.stringify(x.player), JSON.stringify(y.player));
});

test('選手作成：渡した乱数の状態を書き換えず、JSON で写しても同じ形', () => {
  const rng = R.create(10);
  const before = JSON.stringify(rng);
  const res = P.create({ name: 'ドパ太郎', position: 'pitcher', mode: 'veryEasy' }, rng);
  assert.equal(JSON.stringify(rng), before);
  assert.notEqual(JSON.stringify(res.rng), before);
  assert.equal(JSON.stringify(json(res)), JSON.stringify(res));
});

test('選手作成：Player の形（docs/api.md 4節）', () => {
  const { player } = P.create({ name: '  ドパ太郎 ', position: 'catcher', mode: 'normal' }, R.create(3));
  assert.deepEqual(Object.keys(player), [
    'id', 'name', 'kind', 'position', 'pitcherStyle', 'growthType', 'growthTypeRevealed', 'genius',
    'initialStats', 'stats', 'abilities', 'breakthroughs',
  ]);
  assert.equal(JSON.stringify(player.breakthroughs), '[]', 'M14（X5）：突破した能力は最初は空');
  assert.equal(player.name, 'ドパ太郎', '前後の空白を除く');
  assert.equal(player.kind, 'batter');
  assert.equal(player.pitcherStyle, null);
  assert.equal(player.growthTypeRevealed, false);
  assert.deepEqual(Object.keys(player.stats), [...C.player.stats.batter]);
  assert.equal(JSON.stringify(player.stats), JSON.stringify(player.initialStats));
  assert.notEqual(player.stats, player.initialStats, 'stats と initialStats は別のオブジェクト');
});

test('選手作成：ID は opts.id を使い、なければ乱数で "p" + 英数字8文字', () => {
  const given = P.create({ name: 'a', position: 'first', mode: 'normal', id: 'pfixed01' }, R.create(1));
  assert.equal(given.player.id, 'pfixed01');
  const ids = new Set();
  let rng = R.create(5);
  for (let i = 0; i < 500; i++) {
    const res = P.create({ name: 'a', position: 'first', mode: 'normal' }, rng);
    rng = res.rng;
    assert.match(res.player.id, /^p[0-9a-z]{8}$/);
    ids.add(res.player.id);
  }
  assert.equal(ids.size, 500, 'ID が重ならない');
});

test('選手作成：名前とポジションとモードを確かめ、正しくなければ BAD_ACTION', () => {
  const rng = R.create(1);
  const bad = (opts) => assert.throws(() => P.create(opts, rng), (e) => e.code === 'BAD_ACTION');
  bad({ name: '', position: 'first', mode: 'normal' });
  bad({ name: '   ', position: 'first', mode: 'normal' });
  bad({ name: 'あいうえおかきくけ', position: 'first', mode: 'normal' }); // 9文字
  bad({ name: 'a', position: 'dh', mode: 'normal' });
  bad({ name: 'a', position: 'first', mode: 'hard' });
  assert.equal(P.create({ name: 'あいうえおかきく', position: 'first', mode: 'normal' }, rng).player.name, 'あいうえおかきく');
  assert.equal(JSON.stringify(P.validateName('　ドパ　')), JSON.stringify({ ok: true, name: 'ドパ', error: null }));
  assert.equal(P.validateName('').error, 'empty');
  assert.equal(P.validateName(null).error, 'empty');
  assert.equal(P.validateName('123456789').error, 'tooLong');
  // サロゲートペアは1文字と数える
  assert.equal(P.validateName('😀😀😀😀😀😀😀😀').ok, true);
});

test('名前：改行・タブなどの制御文字と行・段落の区切りは拒む（badChar。T-308）。前後のものは trim で消える', () => {
  for (const bad of ['ドパ\n太郎', 'ドパ\r\n太郎', 'ドパ\t太郎', 'a\u0000b', 'a\u001fb', 'a\u007fb', 'a\u0085b', 'a\u2028b', 'a\u2029b']) {
    const v = P.validateName(bad);
    assert.equal(v.ok, false, JSON.stringify(bad));
    assert.equal(v.error, 'badChar', JSON.stringify(bad));
  }
  // 前後の改行は空白として除かれる
  assert.equal(JSON.stringify(P.validateName('\nドパ\n')), JSON.stringify({ ok: true, name: 'ドパ', error: null }));
  // 全角空白・記号・絵文字は使える
  for (const ok of ['ドパ　太郎', 'A・B', 'ドパ😀', 'ｄｏｐａ']) assert.equal(P.validateName(ok).ok, true, ok);
  // 選手作成でも BAD_ACTION
  assert.throws(() => P.create({ name: 'ドパ\n太郎', position: 'first', mode: 'normal' }, R.create(1)), (e) => e.code === 'BAD_ACTION');
});

test('初期能力：整数で 5〜25 ＋ポジションの+5（天才型以外）、各値がほぼ均等', () => {
  const n = 21000;
  const res = makeMany(n, { mode: 'normal' }, 11);
  const counts = {};
  let total = 0;
  for (const { player } of res) {
    if (player.genius) continue;
    const pos = C.player.positions[player.position];
    const bonus = pos.kind === 'pitcher' ? C.player.pitcherStyles[player.pitcherStyle].bonusStats : pos.bonusStats;
    for (const stat of C.player.stats[player.kind]) {
      const v = player.initialStats[stat];
      assert.ok(Number.isInteger(v), `${stat}=${v} は整数`);
      const raw = v - (bonus.includes(stat) ? C.player.positionBonus : 0);
      assert.ok(raw >= C.player.initialStatMin && raw <= C.player.initialStatMax, `${stat} の元の値 ${raw}`);
      counts[raw] = (counts[raw] || 0) + 1;
      total++;
    }
  }
  const width = C.player.initialStatMax - C.player.initialStatMin + 1;
  for (let v = C.player.initialStatMin; v <= C.player.initialStatMax; v++) assertRate(counts[v] || 0, total, 1 / width, `元の値${v}`);
});

test('初期能力：ポジションの表どおりの2能力に+5（平均で確かめる）', () => {
  const n = 6000;
  for (const position of POSITIONS.filter((p) => p !== 'pitcher')) {
    const res = makeMany(n, { mode: 'normal', position }, 100 + position.length);
    const mean = {};
    let m = 0;
    for (const { player } of res) {
      if (player.genius) continue;
      m++;
      for (const s of C.player.stats.batter) mean[s] = (mean[s] || 0) + player.initialStats[s];
    }
    const base = (C.player.initialStatMin + C.player.initialStatMax) / 2;
    for (const s of C.player.stats.batter) {
      const expected = base + (C.player.positions[position].bonusStats.includes(s) ? C.player.positionBonus : 0);
      assertNear(mean[s] / m, expected, 0.5, `${position} の ${s} の平均`);
    }
  }
});

test('投手：速球派と技巧派が半々で、型ごとの2能力に+5', () => {
  const n = 10000;
  const res = makeMany(n, { mode: 'normal', position: 'pitcher' }, 21);
  let power = 0;
  for (const { player } of res) {
    assert.equal(player.kind, 'pitcher');
    assert.deepEqual(Object.keys(player.stats), [...C.player.stats.pitcher]);
    assert.ok(player.pitcherStyle === 'power' || player.pitcherStyle === 'finesse');
    if (player.pitcherStyle === 'power') power++;
    if (player.genius) continue;
    const bonus = C.player.pitcherStyles[player.pitcherStyle].bonusStats;
    for (const s of C.player.stats.pitcher) {
      const v = player.initialStats[s];
      const lo = C.player.initialStatMin + (bonus.includes(s) ? C.player.positionBonus : 0);
      assert.ok(v >= lo && v <= lo + (C.player.initialStatMax - C.player.initialStatMin), `${player.pitcherStyle} ${s}=${v}`);
    }
  }
  assertRate(power, n, C.player.pitcherPowerStyleProb, '速球派の割合');
});

test('成長型：早熟30%・普通45%・晩成25%、最初は伏せる', () => {
  const n = 30000;
  const res = makeMany(n, { mode: 'normal' }, 31);
  const c = { early: 0, normal: 0, late: 0 };
  for (const { player } of res) {
    c[player.growthType]++;
    assert.equal(player.growthTypeRevealed, false);
  }
  for (const k of Object.keys(C.growthTypes)) assertRate(c[k], n, C.growthTypes[k].prob, `成長型 ${k}`);
  // 天才型とは独立（天才型の中でも同じ割合。超接待は天才型が多いのでそこで確かめる）
  const v = makeMany(n, { mode: 'veryEasy' }, 32).filter((x) => x.player.genius);
  const cv = { early: 0, normal: 0, late: 0 };
  for (const { player } of v) cv[player.growthType]++;
  for (const k of Object.keys(C.growthTypes)) assertRate(cv[k], v.length, C.growthTypes[k].prob, `天才型の成長型 ${k}`);
});

test('天才型：モード別の出現率（通常・接待2%、超接待20%）', () => {
  const n = 30000;
  for (const mode of Object.keys(C.modes)) {
    const res = makeMany(n, { mode }, 41 + mode.length);
    const g = res.filter((x) => x.player.genius).length;
    assertRate(g, n, C.genius[mode].prob, `${mode} の天才型`);
  }
});

test('天才型：初期能力に全項目+10（超接待は+5）、レアの特殊能力を1つだけ持つ', () => {
  for (const mode of Object.keys(C.modes)) {
    const res = makeMany(20000, { mode }, 51 + mode.length).filter((x) => x.player.genius);
    assert.ok(res.length > 100, `${mode} の天才型の人数 ${res.length}`);
    const bonusMean = [];
    const rareCount = {};
    for (const { player, events } of res) {
      const pos = C.player.positions[player.position];
      const bonus = pos.kind === 'pitcher' ? C.player.pitcherStyles[player.pitcherStyle].bonusStats : pos.bonusStats;
      for (const s of C.player.stats[player.kind]) {
        const v = player.initialStats[s];
        const raw = v - (bonus.includes(s) ? C.player.positionBonus : 0) - C.genius[mode].initialBonus;
        assert.ok(raw >= C.player.initialStatMin && raw <= C.player.initialStatMax, `${mode} ${s}=${v}`);
        bonusMean.push(raw);
      }
      assert.equal(player.abilities.length, C.genius[mode].startingRareCount);
      const a = player.abilities[0];
      assert.equal(a.kind, 'rare');
      assert.equal(a.source, 'start');
      assert.equal(a.stage, null);
      assert.equal(a.year, 0);
      assert.equal(a.from, null);
      rareCount[a.id] = (rareCount[a.id] || 0) + 1;
      // イベント：playerCreated → geniusRevealed → abilityGained
      assert.deepEqual(json(events.map((e) => e.type)), ['playerCreated', 'geniusRevealed', 'abilityGained']);
      assert.equal(events[1].mode, mode);
      assert.equal(events[1].initialBonus, C.genius[mode].initialBonus);
      assert.equal(events[2].source, 'start');
      assert.equal(events[2].from, null);
    }
    const avg = bonusMean.reduce((x, y) => x + y, 0) / bonusMean.length;
    assertNear(avg, (C.player.initialStatMin + C.player.initialStatMax) / 2, 0.6, `${mode} の天才型の元の値の平均`);
    // レアは6種すべてが出る（等確率）
    assert.deepEqual(Object.keys(rareCount).sort(), json(A.rareIds()).sort());
  }
});

test('最初の特殊能力（天才型以外）：通常30%・マイナス10%を独立に抽選（D-019）', () => {
  const n = 40000;
  const res = makeMany(n, { mode: 'normal' }, 61).filter((x) => !x.player.genius);
  const m = res.length;
  let talent = 0;
  let minus = 0;
  let both = 0;
  const minusKinds = {};
  for (const { player, events } of res) {
    const kinds = player.abilities.map((a) => a.kind);
    assert.ok(!kinds.includes('rare'), '天才型以外はレアを持たない');
    const t = kinds.filter((k) => k === 'talent').length;
    const mi = kinds.filter((k) => k === 'minus').length;
    assert.ok(t <= 1 && mi <= 1);
    if (t) talent++;
    if (mi) minus++;
    if (t && mi) both++;
    for (const a of player.abilities) {
      assert.equal(a.source, 'start');
      if (a.kind === 'talent') {
        // 自分の区分の能力の才
        assert.ok(C.player.stats[player.kind].includes(A.talentStat(a.id)), `${player.kind} に ${a.id}`);
      }
      if (a.kind === 'minus') minusKinds[a.id] = (minusKinds[a.id] || 0) + 1;
    }
    assert.equal(events.filter((e) => e.type === 'abilityGained').length, player.abilities.length);
    assert.equal(events.filter((e) => e.type === 'geniusRevealed').length, 0);
  }
  const pt = C.startingAbilities.talentProb;
  const pm = C.startingAbilities.minusProb;
  assertRate(talent, m, pt, '通常の特殊能力');
  assertRate(minus, m, pm, 'マイナス能力');
  assertRate(both, m, pt * pm, '両方（独立なら 3%）');
  for (const id of A.minusIds()) assertRate(minusKinds[id] || 0, minus, 1 / A.minusIds().length, `マイナス ${id}`);
});

test('最初の特殊能力：才は自分の区分の能力からほぼ均等に選ばれる', () => {
  for (const position of ['pitcher', 'first']) {
    const res = makeMany(30000, { mode: 'normal', position }, 71 + position.length);
    const c = {};
    let k = 0;
    for (const { player } of res) {
      for (const a of player.abilities) {
        if (a.kind !== 'talent') continue;
        c[a.id] = (c[a.id] || 0) + 1;
        k++;
      }
    }
    const ids = A.talentIdsFor(C.player.positions[position].kind);
    assert.deepEqual(Object.keys(c).sort(), json(ids).sort());
    for (const id of ids) assertRate(c[id], k, 1 / ids.length, `${position} の ${id}`);
  }
});

test('特殊能力の持ち物：上限5つ（上限5の config。M16 の既定は上限なし）、同じものは2つ持たない、元の配列は変えない', () => {
  // M16（T-1601、Q4・D-186）：既定は上限なし（null）。上限5は M15 の値の config で確かめる
  const C5 = Dopa.createConfig({ abilities: { maxCount: 5 } });
  const ids = ['talent:power', 'practiceDemon', 'injuryProne', 'talent:speed', 'bigStage', 'limitless'];
  const addAll = (config) => {
    let list = [];
    const results = [];
    for (const id of ids) {
      const before = list;
      const beforeJson = JSON.stringify(before);
      const r = A.add(list, A.makeEntry(id, 'start', null, 0, null), config);
      results.push(r.result);
      assert.equal(JSON.stringify(before), beforeJson, '元の配列は変わらない');
      list = r.abilities;
    }
    return { list, results };
  };
  const five = addAll(C5);
  assert.deepEqual(five.results, ['added', 'added', 'added', 'added', 'added', 'full']);
  assert.equal(five.list.length, C5.abilities.maxCount);
  // 上限なし（既定）なら6つ目も足せる
  const all = addAll(undefined);
  assert.deepEqual(all.results, ['added', 'added', 'added', 'added', 'added', 'added']);
  const list = five.list;
  assert.equal(A.add(list.slice(0, 2), A.makeEntry('talent:power', 'homeRun', 'high', 1, null)).result, 'owned');
  assert.equal(A.kindOf('talent:power'), 'talent');
  assert.equal(A.kindOf('talent:nothing'), null);
  assert.equal(A.kindOf('zoneBody'), 'rare');
  assert.equal(A.kindOf('plateau'), 'minus');
  assert.equal(A.kindOf('unknown'), null);
  const inh = A.makeEntry('bigStage', 'inherit', 'high', 3, { id: 'p1', name: 'せんぱい', extra: 1 });
  assert.equal(JSON.stringify(inh.from), JSON.stringify({ id: 'p1', name: 'せんぱい' }));
});
