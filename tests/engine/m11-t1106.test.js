'use strict';
// T-1106（M11「ストレスを減らす」、D-107）：エンジンの V8・V9。
//
// V8 ドラフトの納得感（D-110）：
//   - Dopa.engine.refuseOutlook（拒否して進んだときに最後までに指名される見込み。config.draft.refuseOutlook）
//   - Dopa.engine.continueOutlook（高卒社会人の「続ける」の来年の見込みと、2年続けて低いときの silent）
//   - 高校の間の「大学で伸ばす道」は、M9 の scoutOutlook（level と university.reached）だけで出せること
// V9 記録と称号（D-109）：
//   - Dopa.save.rosterRecords（名鑑の記録。新しい保存のキーを作らない。古い保存データでも壊れない）
//   - Dopa.view.titles（結果カードの称号。指名漏れ・引退の周回でも出す）
//   - Dopa.view.recordUpdates（名鑑の記録の更新。指名漏れの周回でも出す）
//
// どれも表示だけの目安で、乱数を引かず state を変えない（指名率・伸び・スカウト評価には影響しない）。
// sim の値が M10 と同じことは node tools/sim.mjs で確かめる
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { makeSaved } = require('./helpers/saved.js');
const { json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const V = Dopa.view;
const S = Dopa.save;
const core = Dopa.core;

const TOP_TIER = C.tournament.tiers.length - 1;
const REFUSE = C.draft.choices.drafted[1];
const CONTINUE = C.draft.choices.undrafted[1];

// ---------------------------------------------------------------------------
// 道具
// ---------------------------------------------------------------------------

// 自動プレイ（smart）で進め、stopAt が真を返した局面で止める。止まらなければ phase: 'result' の state
function playUntil(seed, stopAt, config) {
  const Cc = config || C;
  const s = core.game.newGame({ seed, now: 0 }, Cc).state;
  for (let i = 0; s.phase !== 'result' && i < 500; i++) {
    if (stopAt && stopAt(s)) return s;
    core.game.apply(s, core.sim.autoAction(s, { mode: 'normal' }, Cc), Cc);
  }
  return s;
}

// 条件に合う局面が出る最初の seed を探す（見つからなければ例外）
function findState(stopAt, max) {
  for (let seed = 1; seed <= (max || 3000); seed++) {
    const s = playUntil(seed, stopAt);
    if (stopAt(s)) return { seed, state: s };
  }
  throw new Error('条件に合う局面が見つかりません');
}

// 段階の記録（StageRecord。docs/api.md 4節）。tiers はその段階の毎年の大会の結果（段）
function stageRec(stage, type, tiers) {
  return {
    stage,
    school: { type, stage, name: 'テスト校', label: core.school.schoolLabel(type, stage, C) },
    regularYear: 1,
    years: tiers.map((t, i) => ({ year: i + 1, spin: i + 1, regular: true, role: 'regular', luck: null, zone: false, injured: false, tier: t, release: null })),
    bestTier: tiers.reduce((a, t) => (t === null ? a : Math.max(a, t)), -1),
    tournamentScout: null,
    draft: null,
    drafts: [],
  };
}

// phase: 'result' の state を手で作る（docs/api.md 4節）。over で中身を差し替える
function resultState(over) {
  const o = over || {};
  const kind = o.kind || 'batter';
  const stats = {};
  for (const k of C.player.stats[kind]) stats[k] = o.statValue === undefined ? 55 : o.statValue;
  Object.assign(stats, o.stats || {});
  const ending = o.ending === undefined ? { type: 'retired', reason: 'quit', release: null, saved: false, stage: 'high', route: 'high', drafted: false, draftRank: null, draftAge: C.draft.ages.high, joinBonus: null, joinGrowth: null, overall: core.draft.overall(stats), refused: [] } : o.ending;
  return {
    v: 1,
    seed: 1,
    rng: { a: 1, b: 2, c: 3, d: 4 },
    createdAt: 0,
    phase: o.phase === undefined ? 'result' : o.phase,
    pending: null,
    mode: o.mode || 'normal',
    player: {
      id: 'ptest0001',
      name: 'ドパ太郎',
      kind,
      position: kind === 'pitcher' ? 'pitcher' : 'short',
      pitcherStyle: kind === 'pitcher' ? 'power' : null,
      growthType: 'normal',
      growthTypeRevealed: true,
      genius: !!o.genius,
      initialStats: Object.assign({}, stats),
      stats,
      abilities: o.abilities || [],
    },
    teammates: [],
    teammateBonus: 0,
    career: {
      stage: 'high',
      year: 3,
      spin: 12,
      school: null,
      regular: true,
      role: 'regular',
      zoneYears: 0,
      luck: null,
      stages: o.stages || [stageRec('high', 'public', [1, 1, 1])],
    },
    result: o.result === undefined ? null : o.result,
    ending,
    setup: { playerId: 'ptest0001', teammateBonus: null, prev: null },
  };
}

// 入団して終わった state（route・順位・総合を指定）
function joinedState(over) {
  const o = over || {};
  const s = resultState(Object.assign({}, o, { ending: null }));
  const overall = core.draft.overall(s.player.stats);
  s.ending = {
    type: 'joined',
    reason: 'joined',
    release: null,
    saved: true,
    stage: o.stage || 'high',
    route: o.route || 'high',
    drafted: true,
    draftRank: o.draftRank === undefined ? 3 : o.draftRank,
    draftAge: C.draft.ages[o.route || 'high'],
    joinBonus: 2,
    joinGrowth: 2,
    overall,
    refused: [],
  };
  s.result = { overall: core.save.round(overall, C) };
  return s;
}

const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);
const titleIds = (state) => json(V.titles(state)).map((t) => t.id);

// ---------------------------------------------------------------------------
// V8 (1) refuseOutlook
// ---------------------------------------------------------------------------

test('V8：refuseOutlook は draftChoice で refuse が選べるときだけ値を返し、ほかは null', () => {
  const found = findState((s) => s.phase === 'draftChoice' && s.pending.kind === 'high' && s.pending.drafted);
  const o = E.refuseOutlook(found.state);
  const row = C.draft.refuseOutlook.high.normal;
  deq(json(o), { kind: 'high', mode: 'normal', nextRoute: found.state.pending.nextRoute, chance: row.chance, measuredN: row.n });
  assert.ok(found.state.pending.options.includes(REFUSE), '指名されたときの選択肢に拒否がある');

  // phase が合わなければ null（例外ではない）
  assert.equal(E.refuseOutlook(resultState()), null);
  assert.equal(E.refuseOutlook(playUntil(1, (s) => s.pending.type === 'spin')), null);
  // state が null・object でなければ Error
  assert.throws(() => E.refuseOutlook(null), /状態/);
  assert.throws(() => E.refuseOutlook('x'), /状態/);
});

test('V8：大学のドラフトで指名された場面でも refuseOutlook が出る（高校・大学の2通り）', () => {
  const found = findState((s) => s.phase === 'draftChoice' && s.pending.kind === 'university' && s.pending.drafted);
  const o = E.refuseOutlook(found.state);
  assert.equal(o.kind, 'university');
  assert.equal(o.mode, 'normal');
  assert.equal(o.chance, C.draft.refuseOutlook.university.normal.chance);
  assert.equal(o.measuredN, C.draft.refuseOutlook.university.normal.n);
  assert.equal(o.nextRoute, C.draft.nextStageIfUndrafted.university);
});

test('V8：refuseOutlook はモード別の値を返す（PO の決定 2026-12-08）', () => {
  // 同じ局面でも、モードが違えば config の違う行を返す（接待・超接待は実際に拒否しても指名されやすい）
  const found = findState((s) => s.phase === 'draftChoice' && s.pending.kind === 'high' && s.pending.drafted);
  for (const mode of Object.keys(C.modes)) {
    const st = json(found.state);
    st.mode = mode;
    const o = E.refuseOutlook(st);
    const row = C.draft.refuseOutlook.high[mode];
    assert.equal(o.mode, mode);
    assert.equal(o.chance, row.chance, mode + ' の見込み');
    assert.equal(o.measuredN, row.n);
  }
  // 通常 ＜ 接待 ＜ 超接待（モードがやさしいほど、拒否しても最後に指名されやすい）
  for (const kind of ['high', 'university']) {
    const t = C.draft.refuseOutlook[kind];
    assert.ok(t.normal.chance < t.easy.chance && t.easy.chance < t.veryEasy.chance, kind + ': ' + [t.normal.chance, t.easy.chance, t.veryEasy.chance].join(' < '));
  }
});

test('V8：config.draft.refuseOutlook の形と値（6通り。PO の実測〔高卒・通常は89%〕とおおむね合う）', () => {
  deq(Object.keys(C.draft.refuseOutlook), ['high', 'university']);
  for (const kind of ['high', 'university']) {
    deq(Object.keys(C.draft.refuseOutlook[kind]), Object.keys(C.modes), kind + ' はモード別');
    for (const mode of Object.keys(C.modes)) {
      const row = C.draft.refuseOutlook[kind][mode];
      assert.ok(row.chance > 0 && row.chance < 1, kind + '/' + mode + ' の見込み: ' + row.chance);
      // 20万人を回して測った人数（拒否の場面に来た人数）。見込みの標準誤差が 0.5pt 以下になる人数
      assert.ok(Number.isInteger(row.n) && row.n > 1000, kind + '/' + mode + ' の測った人数: ' + row.n);
      assert.ok(Math.sqrt((row.chance * (1 - row.chance)) / row.n) <= 0.005, kind + '/' + mode + ' の測定の精度');
    }
  }
  const high = C.draft.refuseOutlook.high.normal;
  // M15（T-1501）：仕組みを入れた調整の前の値で 0.96 になった（候補4つ・小学の毎年の大会で指名されやすくなった）ので
  // 上の端を 0.94 → 0.97 に広げた。T-1503 の調整のあとに測り直して 0.91 になったので、上の端を 0.94 に戻した
  assert.ok(high.chance >= 0.84 && high.chance <= 0.94, '高卒・通常の拒否の見込み: ' + high.chance);
});

test('V8：config の見込みは sim の測定（tools/sim.mjs --refuse と同じ計算）と合う（6通り）', () => {
  // 人数は本番の測定（各20万人）より少ないので、二項分布の5標準誤差で比べる
  const n = 2500;
  for (const kind of ['high', 'university']) {
    for (const mode of Object.keys(C.modes)) {
      const spec = core.sim.refuseSpecOf({ n, seed: 101, mode, kind }, C);
      const r = core.sim.finishRefuse(spec, core.sim.refuseSimulate(spec, 0, n, C));
      assert.ok(r.reached > 80, kind + '/' + mode + ' の拒否の場面に来た人数が少なすぎる: ' + r.reached);
      const p = C.draft.refuseOutlook[kind][mode].chance;
      const tol = 5 * Math.sqrt((p * (1 - p)) / r.reached) + 0.01;
      assert.ok(Math.abs(r.chance - p) <= tol, kind + '/' + mode + ': 測定 ' + r.chance.toFixed(4) + ' / config ' + p + '（許容 ±' + tol.toFixed(4) + '、' + r.reached + '人）');
    }
  }
});

test('V8：refuseSimulate は分け方によらず同じ値（人ごとの足し算だけ）', () => {
  const spec = core.sim.refuseSpecOf({ n: 600, seed: 7, mode: 'normal', kind: 'high' }, C);
  const whole = core.sim.refuseSimulate(spec, 0, 600, C);
  const parts = core.sim.emptyRefuseAcc();
  for (const [from, to] of [[0, 137], [137, 400], [400, 600]]) {
    core.sim.mergeRefuseAcc(parts, core.sim.refuseSimulate(spec, from, to, C));
  }
  deq(json(parts), json(whole));
});

// ---------------------------------------------------------------------------
// V8 (2)(3) continueOutlook
// ---------------------------------------------------------------------------

test('V8：continueOutlook は高卒社会人の「続ける」で来年の見込みを返す（今年の確率は実際の判定と同じ）', () => {
  const found = findState((s) => s.phase === 'draftChoice' && typeof s.pending.nextYear === 'number');
  const st = found.state;
  const p = st.pending;
  const o = E.continueOutlook(st);
  const stage = st.career.stage;
  const record = st.career.stages[st.career.stages.length - 1];
  assert.equal(o.year, p.nextYear);
  assert.equal(o.age, core.draft.ageAt(stage, p.nextYear, C));
  // 今年の見込みは、実際に引いたドラフトの確率（DraftResult.chance）とぴったり同じ
  assert.equal(o.nowChance, record.draft.chance);
  // 来年の見込みは、いまのスカウト評価に来年の年齢のラインを当てた値
  const total = E.scoutBreakdown(st).total;
  assert.equal(o.chance, E.draftChance(total, p.kind, st.mode, o.age));
  // 来年の年齢のラインは今年より高い（残るほど指名されにくい）ので、来年の見込みは今年以下
  assert.ok(o.chance <= o.nowChance);
  assert.equal(typeof o.silent, 'boolean');
});

test('V8：silent は「今年と来年がどちらも config.draft.outlookSilentBelow 未満」のとき', () => {
  // M15（T-1501）：見込みが2年とも低い例を探す（M14 までは最初に見つかる高卒社会人の「続ける」がそうだった。
  // M15 で乱数の並びと伸びが変わり、最初の例が変わった）
  const low = (s) => {
    if (s.phase !== 'draftChoice' || typeof s.pending.nextYear !== 'number') return false;
    const o = E.continueOutlook(s);
    return o.nowChance < C.draft.outlookSilentBelow && o.chance < C.draft.outlookSilentBelow;
  };
  const found = findState(low);
  const st = found.state;
  const o = E.continueOutlook(st);
  assert.ok(o.nowChance < C.draft.outlookSilentBelow && o.chance < C.draft.outlookSilentBelow, '見込みが2年とも低い例');
  assert.equal(o.silent, true, 'この例は「もう声はかからない」と言い切れる');

  // しきい値は config から読む（0 にすればどんな値でも言い切らない）
  const never = Dopa.createConfig({ draft: { outlookSilentBelow: 0 } });
  assert.equal(E.continueOutlook(st, never).silent, false);

  // 力のある選手（能力を上げた写し）は言い切らない
  const strong = json(st);
  for (const k of Object.keys(strong.player.stats)) strong.player.stats[k] = 92;
  const so = E.continueOutlook(strong);
  assert.ok(so.nowChance > C.draft.outlookSilentBelow, '見込み: ' + so.nowChance);
  assert.equal(so.silent, false);
});

test('V8：continueOutlook は高校・大学の「進む」（段階が変わる）と、ほかの局面では null', () => {
  const high = findState((s) => s.phase === 'draftChoice' && !s.pending.drafted && s.pending.nextYear === null);
  assert.ok(high.state.pending.options.includes(CONTINUE));
  assert.equal(E.continueOutlook(high.state), null, '段階が変わる「進む」は来年の見込みを出さない');
  const drafted = findState((s) => s.phase === 'draftChoice' && s.pending.drafted);
  assert.equal(E.continueOutlook(drafted.state), null);
  assert.equal(E.continueOutlook(resultState()), null);
  assert.throws(() => E.continueOutlook(null), /状態/);
});

test('V8：見込みの関数は state も乱数も変えない（表示だけ）', () => {
  for (const stopAt of [
    (s) => s.phase === 'draftChoice' && s.pending.drafted,
    (s) => s.phase === 'draftChoice' && typeof s.pending.nextYear === 'number',
  ]) {
    const st = findState(stopAt).state;
    const before = json(st);
    E.refuseOutlook(st);
    E.continueOutlook(st);
    E.scoutOutlook(st);
    deq(json(st), before, 'state（rng を含む）が変わっていない');
  }
});

// ---------------------------------------------------------------------------
// V8 (4) 高校の間の「大学で伸ばす道」（M9 の scoutOutlook だけで出せる）
// ---------------------------------------------------------------------------

test('V8：高校の間の scoutOutlook が「高卒の見込み（level）」と「大学の道（university.reached）」を返す', () => {
  let seen = 0;
  for (let seed = 1; seed <= 40; seed++) {
    for (const year of [1, 2, 3]) {
      const st = playUntil(seed, (s) => s.career && s.career.stage === 'high' && s.career.year === year && s.pending.type === 'spin');
      if (st.phase === 'result') continue;
      const o = E.scoutOutlook(st);
      assert.ok(o, '高校の間は注目度が出る');
      assert.equal(o.draftKind, 'high');
      assert.equal(o.year, C.timeline.stages.high.draftYears[0]);
      assert.ok(C.scout.outlook.some((l) => l.id === o.level), '段は config.scout.outlook のどれか');
      assert.ok(o.university, '高校の間は大学の目安が付く');
      assert.equal(o.university.threshold, C.draft.universityThreshold);
      assert.equal(o.university.overall, core.draft.overall(st.player.stats));
      assert.equal(o.university.reached, o.university.overall >= o.university.threshold);
      seen++;
    }
  }
  assert.ok(seen >= 60, '確かめた局面の数: ' + seen);
});

test('V8：高卒の指名が圏外でも、大学の道が見える選手がいる（V8 の「前向きに出す」が成り立つ）', () => {
  let noneAndUniversity = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const st = playUntil(seed, (s) => s.career && s.career.stage === 'high' && s.career.year === 1 && s.pending.type === 'spin');
    if (st.phase === 'result') continue;
    const o = E.scoutOutlook(st);
    if (o && o.level === 'none' && o.university && o.university.reached) noneAndUniversity++;
  }
  assert.ok(noneAndUniversity > 0, '圏外かつ大学に届く選手の数: ' + noneAndUniversity);
});

// ---------------------------------------------------------------------------
// V9 (1) rosterRecords（名鑑の記録）
// ---------------------------------------------------------------------------

test('V9：rosterRecords は空の名鑑で count 0・記録は null', () => {
  deq(json(S.rosterRecords([])), { count: 0, bestOverall: null, bestRank: null, championships: 0 });
  deq(json(S.rosterRecords(null)), { count: 0, bestOverall: null, bestRank: null, championships: 0 });
  deq(json(S.rosterRecords('x')), { count: 0, bestOverall: null, bestRank: null, championships: 0 });
});

test('V9：rosterRecords は最高総合・最高順位・大会の最高の段の通算・人数を集める', () => {
  const a = makeSaved(C, { id: 'pa0000001', overall: 62.5, draftRank: 3 });
  const b = makeSaved(C, { id: 'pb0000001', overall: 71.25, draftRank: 5 });
  const c = makeSaved(C, { id: 'pc0000001', overall: 50, draftRank: 1 });
  const r = S.rosterRecords([a, b, c]);
  assert.equal(r.count, 3);
  assert.equal(r.bestOverall, 71.25);
  assert.equal(r.bestRank, 1, '1がいちばん良い');
  // makeSaved の経歴は高校の tiers が [2, 3, 4]（最高の段が1年）。3人で3
  assert.equal(r.championships, 3);
  assert.equal(S.rosterRecords([a]).championships, core.save.topTierYears(a, C));
});

test('V9：大会の最高の段の通算は、全段階の毎年の結果から数える', () => {
  const p = makeSaved(C, {
    career: [
      { stage: 'junior', school: { type: 'public', name: '東みどり中学' }, regularYear: 1, tiers: [TOP_TIER, 2, TOP_TIER], bestTier: TOP_TIER, draft: null },
      { stage: 'high', school: { type: 'elite', name: '青嵐高' }, regularYear: 1, tiers: [TOP_TIER, TOP_TIER, TOP_TIER], bestTier: TOP_TIER, draft: { kind: 'high', scout: 90, line: 77, drafted: true, rank: 1, decision: 'join' } },
    ],
    draftRank: 1,
  });
  assert.equal(S.rosterRecords([p]).championships, 5);
});

test('V9：rosterRecords は古い保存データ（M6〜M10 の形）でも壊れない', () => {
  // M8 までの形（経歴に roles・drafts がなく、draft に year・age がない）
  const old = makeSaved(C, { id: 'pold00001' });
  assert.equal(old.career[1].roles, undefined);
  assert.equal(old.career[1].drafts, undefined);
  assert.equal(old.career[1].draft.year, undefined);
  // 読めない項目がある選手（経歴なし・総合なし・順位なし）も例外にならず、数えないだけ
  const broken = [{}, { overall: 'x', draftRank: null, career: null }, { career: [{ tiers: null }] }, { career: [{}] }];
  const r = S.rosterRecords([old].concat(broken));
  assert.equal(r.count, 5, '人数は配列の長さ');
  assert.equal(r.bestOverall, old.overall);
  assert.equal(r.bestRank, old.draftRank);
  assert.equal(r.championships, 1);
  // 実際の保存データの読み込み（parse）を通した形でも同じ
  const parsed = S.parse(S.serialize({ v: C.save.storeVersion, players: [old] }), C);
  assert.equal(parsed.ok, true);
  deq(json(S.rosterRecords(parsed.store.players)), json(S.rosterRecords([old])));
});

test('V9：rosterRecords は渡した配列と選手を書き換えない', () => {
  const list = [makeSaved(C, { id: 'pa0000001' }), makeSaved(C, { id: 'pb0000001' })];
  const before = json(list);
  S.rosterRecords(list);
  deq(json(list), before);
});

test('V9：新しい localStorage のキーは作らない（D-109）', () => {
  // M14（X5、D-151 (7)）：breakthroughPlayerVersion は SavedPlayer の版の番号で、localStorage のキーではない
  deq(Object.keys(C.save).sort(), ['breakthroughPlayerVersion', 'lastSetup', 'maxPlayers', 'playerVersion', 'statDecimals', 'storageKey', 'storeVersion']);
  assert.equal(C.save.storageKey, 'dopadama.v1');
  deq(json(C.save.lastSetup), { pref: 'last', version: 1 });
});

// ---------------------------------------------------------------------------
// V9 (2) titles（称号）
// ---------------------------------------------------------------------------

test('V9：config.result.titles の形（12個まで、id は重ならない、文は空でない、条件の名前が config に合う）', () => {
  const rows = C.result.titles;
  // PM の暫定は10個。PO の決定（2026-12-08）で「全国出場」「不屈」を足して12個
  assert.ok(rows.length > 0 && rows.length <= 12, '称号の数: ' + rows.length);
  const ids = rows.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, 'id が重なっていない');
  for (const r of rows) {
    assert.equal(typeof r.id, 'string');
    assert.ok(r.label.length > 0 && r.note.length > 0, r.id + ' の文');
    if (Array.isArray(r.hiddenBy)) for (const id of r.hiddenBy) assert.ok(ids.includes(id), r.id + ' の hiddenBy: ' + id);
    if (r.schoolTypes) {
      assert.ok(Object.prototype.hasOwnProperty.call(C.timeline.stages, r.schoolTypes.stage));
      for (const t of r.schoolTypes.types) assert.ok(Object.prototype.hasOwnProperty.call(C.schools.types, t));
    }
    if (Array.isArray(r.routes)) for (const k of r.routes) assert.ok(Object.prototype.hasOwnProperty.call(C.draft.lines, k));
    if (r.tierAtLeast) {
      assert.ok(r.tierAtLeast.tier >= 0 && r.tierAtLeast.tier <= TOP_TIER, r.id + ' の段: ' + r.tierAtLeast.tier);
      for (const st of r.tierAtLeast.stages || []) assert.ok(Object.prototype.hasOwnProperty.call(C.timeline.stages, st), r.id + ' の段階: ' + st);
    }
    if (Array.isArray(r.endingReasons)) for (const k of r.endingReasons) assert.ok(Object.prototype.hasOwnProperty.call(C.draft.endingLabels, k), r.id + ' の終わり方: ' + k);
  }
  // 「才能の塊」は M15 までの特殊能力の上限と同じ数（5）。M16（Q4、D-186 (3)・D-188 (9)）で上限はなくなった（null）が、
  // 称号は5のまま（参照モードの上限の5と同じ）
  assert.equal(rows.find((r) => r.id === 'talented').minAbilities, 5);
  assert.equal(C.abilities.maxCount, null);
  assert.equal(rows.find((r) => r.id === 'talented').minAbilities, Dopa.createConfig(Dopa.configPatches.reference).abilities.maxCount);
  // 「全国出場」は、段2が「全国出場」を意味する段階（小学・中学・高校）だけを見る
  const ns = rows.find((r) => r.id === 'nationalStage').tierAtLeast;
  for (const st of ns.stages) {
    assert.ok(C.tournament.tierLabels[st][ns.tier].includes('全国出場'), st + ' の段' + ns.tier + ' は全国出場: ' + C.tournament.tierLabels[st][ns.tier]);
  }
});

test('V9：名鑑の記録と「更新！」の文（大会制覇。PO の決定 2026-12-08）', () => {
  // 全段階を通した通算は「全国優勝」ではなく「大会制覇」（段4は大学では春秋連覇、社会人では前後期完全優勝）
  deq(Object.keys(C.result.recordLabels).sort(), ['bestOverall', 'bestRank', 'championships', 'count']);
  deq(Object.keys(C.result.updateLabels).sort(), ['bestOverall', 'bestRank', 'championship']);
  assert.equal(C.result.recordLabels.championships, '大会制覇');
  assert.equal(C.result.titles.find((r) => r.id === 'champion').label, '大会制覇');
  for (const v of Object.values(C.result.recordLabels).concat(Object.values(C.result.updateLabels))) {
    assert.ok(!String(v).includes('全国優勝'), '全段階の通算に「全国優勝」は使わない: ' + v);
  }
  // 段階ごとの個別の成績の名前は、いままでどおり段階ごとの正しい名前のまま
  assert.equal(V.tierLabel(TOP_TIER, 'high'), '全国優勝');
  assert.equal(V.tierLabel(TOP_TIER, 'university'), '春秋連覇');
  assert.equal(V.tierLabel(TOP_TIER, 'workHigh'), '前後期完全優勝');
});

test('V9：titles は phase が result でなければ空、state が null なら Error', () => {
  deq(V.titles(resultState({ phase: 'spin' })), []);
  deq(V.titles(playUntil(1, (s) => s.pending.type === 'spin')), []);
  assert.throws(() => V.titles(null), /状態/);
});

test('V9：称号は条件を満たしたときだけ出る（1つずつ）', () => {
  // 何も満たさない選手（能力55・大会の最高の段なし・引退・特殊能力なし・天才型でない）
  deq(titleIds(resultState()), []);

  // ドラ1（入団・1位）と高卒入団
  deq(titleIds(joinedState({ draftRank: 1, route: 'high' })), ['draft1', 'highJoin']);
  deq(titleIds(joinedState({ draftRank: 2, route: 'high' })), ['highJoin']);

  // 遅咲き（社会人から入団）。高卒入団は出ない
  deq(titleIds(joinedState({ draftRank: 4, route: 'workHigh', stage: 'workHigh' })), ['lateBloom']);
  deq(titleIds(joinedState({ draftRank: 4, route: 'workUniv', stage: 'workUniv' })), ['lateBloom']);

  // 大会制覇（大会のいちばん上を1度）。全国出場は hiddenBy で譲る
  deq(titleIds(resultState({ stages: [stageRec('high', 'public', [1, TOP_TIER, 2])] })), ['champion']);
  // 3連覇（同じ段階で3年続けて）。大会制覇と全国出場は hiddenBy で譲る
  deq(titleIds(resultState({ stages: [stageRec('high', 'public', [TOP_TIER, TOP_TIER, TOP_TIER])] })), ['threePeat']);
  // 段階をまたぐ3年は3連覇にならない（大会制覇だけ）
  deq(
    titleIds(resultState({ stages: [stageRec('junior', 'public', [1, 1, TOP_TIER]), stageRec('high', 'public', [TOP_TIER, TOP_TIER, 1])] })),
    ['champion']
  );

  // 全国出場（中学・高校で段2以上）。段1までなら出ない
  deq(titleIds(resultState({ stages: [stageRec('high', 'public', [1, 2, 1])] })), ['nationalStage']);
  deq(titleIds(resultState({ stages: [stageRec('junior', 'public', [1, 1, 2])] })), ['nationalStage']);
  deq(titleIds(resultState({ stages: [stageRec('high', 'public', [1, 1, 1])] })), []);
  // 小学・大学・社会人の段2では出ない（小学は称号の重みのため、大学・社会人の段2は「リーグ2位」で全国出場ではない）
  deq(titleIds(resultState({ stages: [stageRec('elementary', 'kids', [null, null, null, null, null, 2])] })), []);
  deq(titleIds(resultState({ stages: [stageRec('university', 'public', [2, 2, 2, 2])] })), []);
  // 全国ベスト8（段3）でも全国出場は出る（段2以上）
  deq(titleIds(resultState({ stages: [stageRec('high', 'public', [1, TOP_TIER - 1, 1])] })), ['nationalStage']);

  // 怪物（能力90以上が1つ）とオールラウンド（全能力60以上）
  deq(titleIds(resultState({ statValue: 59.9 })), []);
  deq(titleIds(resultState({ statValue: 60 })), ['allRound']);
  deq(titleIds(resultState({ statValue: 55, stats: { power: 90 } })), ['monster']);
  deq(titleIds(resultState({ statValue: 55, stats: { power: 89.99 } })), []);
  deq(titleIds(resultState({ statValue: 90 })), ['monster', 'allRound']);

  // 無名校から（高校の種類が poor で入団）
  deq(titleIds(joinedState({ draftRank: 3, route: 'high', stages: [stageRec('high', 'poor', [1, 1, 1])] })), ['highJoin', 'fromNoName']);
  // 入団していなければ出ない
  deq(titleIds(resultState({ stages: [stageRec('high', 'poor', [1, 1, 1])] })), []);
  // 高校以外が poor でも出ない
  deq(titleIds(joinedState({ draftRank: 3, route: 'high', stages: [stageRec('junior', 'poor', [1, 1, 1]), stageRec('high', 'public', [1, 1, 1])] })), ['highJoin']);

  // 才能の塊（特殊能力5つ）
  const five = ['talent:power', 'bigStage', 'practiceDemon', 'zoneBody', 'limitless'].map((id) => ({ id, kind: V.abilityKind(id), source: 'start', from: null, stage: null, year: 0 }));
  deq(titleIds(resultState({ abilities: five })), ['talented']);
  deq(titleIds(resultState({ abilities: five.slice(0, 4) })), []);

  // 天才型
  deq(titleIds(resultState({ genius: true })), ['genius']);
});

test('V9：不屈は「最後のドラフトで指名漏れ」かつ「ドラフトを4回以上受けた」周回だけ', () => {
  // 高卒社会人の5年目まで：高校（指名漏れ）＋ 社会人3・4・5年目 ＝ 4回
  const workDrafts = (years) => years.map((y) => ({ kind: 'workHigh', year: y, age: core.draft.ageAt('workHigh', y, C), scout: { total: 60 }, line: C.draft.lines.workHigh, chance: 0.1, drafted: false, rank: null, decision: y === years[years.length - 1] ? null : 'continue' }));
  const highMiss = { kind: 'high', year: 3, age: 18, scout: { total: 50 }, line: C.draft.lines.high, chance: 0.01, drafted: false, rank: null, decision: 'continue' };
  const make = (years, reason) => {
    const high = stageRec('high', 'public', [1, 1, 1]);
    high.draft = highMiss;
    high.drafts = [highMiss];
    const work = stageRec('workHigh', 'public', [1, 1, 1, 1, 1].slice(0, years.length + 2));
    const ds = workDrafts(years);
    work.draft = ds[ds.length - 1] || null;
    work.drafts = ds;
    return resultState({
      stages: [high, work],
      ending: { type: 'retired', reason, release: null, saved: false, stage: 'workHigh', route: 'workHigh', drafted: false, draftRank: null, draftAge: 23, joinBonus: null, joinGrowth: null, overall: 55, refused: [] },
    });
  };
  // 高校 + 社会人3回 ＝ 4回で、最後のドラフトで指名漏れ
  deq(titleIds(make([3, 4, 5], 'lastDraft')), ['unbroken']);
  // 3回（高校 + 社会人2回）では出ない
  deq(titleIds(make([3, 4], 'lastDraft')), []);
  // 4回受けても、途中でやめた・退団したときは出ない
  deq(titleIds(make([3, 4, 5], 'quit')), []);
  deq(titleIds(make([3, 4, 5], 'released')), []);
  // 入団した周回には出ない（ほかの称号が出る）
  const joined = make([3, 4, 5], 'lastDraft');
  joined.ending = Object.assign({}, joined.ending, { type: 'joined', reason: 'joined', drafted: true, draftRank: 4 });
  assert.ok(!titleIds(joined).includes('unbroken'));
  // 古い保存の形（drafts がなく draft だけ）でも数えられる
  const old = make([3, 4, 5], 'lastDraft');
  for (const r of old.career.stages) delete r.drafts;
  deq(titleIds(old), [], 'drafts がないと draft 1つずつ＝2回なので出ない');
});

// T-1110（PO の決定）：不屈の文が条件（minDrafts）と食い違わないこと。
// 「最後のドラフトまで」と書くと、3回しか受けない大卒社会人の道で出ないのが矛盾して見えるため、回数で書く
test('V9：不屈の説明文は条件の回数（minDrafts）と合う', () => {
  const row = C.result.titles.find((r) => r.id === 'unbroken');
  assert.equal(row.label, '不屈');
  assert.equal(row.minDrafts, 4);
  assert.ok(row.note.includes(row.minDrafts + '回'), '文に回数が入る: ' + row.note);
  assert.ok(!row.note.includes('最後のドラフト'), '「最後のドラフトまで」とは書かない: ' + row.note);
});

test('V9：称号は指名漏れ・引退の周回でも出る（V9 の趣旨）', () => {
  const st = resultState({ statValue: 91, genius: true, stages: [stageRec('high', 'public', [TOP_TIER, 1, 1])] });
  assert.equal(st.ending.type, 'retired');
  assert.equal(st.result, null);
  deq(titleIds(st), ['champion', 'monster', 'allRound', 'genius']);
});

test('V9：称号の並びは config.result.titles の順', () => {
  const order = C.result.titles.map((r) => r.id);
  const st = joinedState({ draftRank: 1, route: 'high', statValue: 91, genius: true, stages: [stageRec('high', 'poor', [TOP_TIER, 1, 1])] });
  const got = titleIds(st);
  deq(got, order.filter((id) => got.includes(id)));
  assert.ok(got.length >= 5, '出た称号: ' + got.join('・'));
});

test('V9：称号の出方が PO の目標に収まる（引退した周回で6〜7割、全体で8割前後、何も出ない周回を2〜3割残す）', () => {
  // 本番の測定は3000周回（報告の数字）。テストは600周回で、ぶれても落ちない幅にする
  const n = 600;
  let titled = 0;
  let ret = 0;
  let retTitled = 0;
  for (let seed = 1; seed <= n; seed++) {
    const st = core.sim.playOne({ seed, mode: 'normal' }, C).state;
    const t = V.titles(st);
    if (t.length) titled++;
    if (st.ending.type !== 'joined') {
      ret++;
      if (t.length) retTitled++;
    }
  }
  const all = titled / n;
  const r = retTitled / ret;
  assert.ok(r >= 0.55 && r <= 0.8, '引退した周回で称号が出る割合: ' + (r * 100).toFixed(1) + '%');
  assert.ok(all >= 0.7 && all <= 0.88, '全体で称号が出る割合: ' + (all * 100).toFixed(1) + '%');
  assert.ok(1 - all >= 0.12, '何も出ない周回: ' + ((1 - all) * 100).toFixed(1) + '%（全部の周回に出てはいけない）');
});

test('V9：通しプレイで出る称号は config の id だけ、文は config のまま', () => {
  const byId = new Map(C.result.titles.map((r) => [r.id, r]));
  const seen = new Set();
  for (let seed = 1; seed <= 400; seed++) {
    const st = core.sim.playOne({ seed, mode: 'normal' }, C).state;
    for (const t of V.titles(st)) {
      const row = byId.get(t.id);
      assert.ok(row, '知らない称号: ' + t.id);
      assert.equal(t.label, row.label);
      assert.equal(t.note, row.note);
      seen.add(t.id);
    }
  }
  // 400周回で半分以上の種類が出る（まれな称号〔3連覇〕は出ないことがある）
  assert.ok(seen.size >= 5, '400周回で出た称号の種類: ' + [...seen].join('・'));
});

// ---------------------------------------------------------------------------
// V9 (3) recordUpdates（記録の更新）
// ---------------------------------------------------------------------------

test('V9：recordUpdates は名鑑が空なら、総合があれば最高総合の更新', () => {
  const empty = S.rosterRecords([]);
  const st = joinedState({ draftRank: 3 });
  deq(json(V.recordUpdates(st, empty)), { bestOverall: true, bestRank: true, championship: false });
  const retired = resultState();
  deq(json(V.recordUpdates(retired, empty)), { bestOverall: true, bestRank: false, championship: false });
});

test('V9：recordUpdates は名鑑の最高を超えたときだけ true（同じ値は更新ではない）', () => {
  const roster = [makeSaved(C, { id: 'pa0000001', overall: 70, draftRank: 3 })];
  const records = S.rosterRecords(roster);
  assert.equal(records.bestOverall, 70);
  assert.equal(records.bestRank, 3);
  assert.equal(records.championships, 1);

  const over = V.recordUpdates(joinedState({ statValue: 70.5, draftRank: 4 }), records);
  assert.equal(over.bestOverall, true);
  const same = V.recordUpdates(joinedState({ statValue: 70, draftRank: 3 }), records);
  assert.equal(same.bestOverall, false, '同じ総合は更新ではない');
  assert.equal(same.bestRank, false, '同じ順位は更新ではない');
  assert.equal(V.recordUpdates(joinedState({ statValue: 69, draftRank: 2 }), records).bestRank, true);
  assert.equal(V.recordUpdates(joinedState({ statValue: 69, draftRank: 6 }), records).bestRank, false);
});

test('V9：recordUpdates の大会制覇は、その周回の通算が名鑑の通算を超えたとき', () => {
  const roster = [makeSaved(C, { id: 'pa0000001' })]; // 最高の段が1年
  const records = S.rosterRecords(roster);
  assert.equal(records.championships, 1);
  const one = resultState({ stages: [stageRec('high', 'public', [TOP_TIER, 1, 1])] });
  assert.equal(V.recordUpdates(one, records).championship, false, '1年では超えない');
  const two = resultState({ stages: [stageRec('high', 'public', [TOP_TIER, 1, TOP_TIER])] });
  assert.equal(V.recordUpdates(two, records).championship, true);
  assert.equal(V.recordUpdates(two, S.rosterRecords([])).championship, true, '名鑑が空なら1年でも更新');
  assert.equal(V.recordUpdates(resultState(), S.rosterRecords([])).championship, false, '優勝がなければ更新ではない');
});

test('V9：recordUpdates は指名漏れ・引退の周回でも出す（保存はしない）', () => {
  const records = S.rosterRecords([makeSaved(C, { id: 'pa0000001', overall: 60, draftRank: 4 })]);
  const st = resultState({ statValue: 75, stages: [stageRec('high', 'public', [TOP_TIER, TOP_TIER, 1])] });
  assert.equal(st.ending.type, 'retired');
  assert.equal(core.save.toSavedPlayer(st, C), null, '引退した周回は保存しない（D-053）');
  const u = V.recordUpdates(st, records);
  assert.equal(u.bestOverall, true, '指名漏れでも「最高総合更新！」を出す');
  assert.equal(u.championship, true);
  assert.equal(u.bestRank, false, '指名されていないので順位の更新はない');
});

test('V9：recordUpdates は phase が result でなければすべて false、state が null なら Error', () => {
  const empty = S.rosterRecords([]);
  deq(json(V.recordUpdates(resultState({ phase: 'spin' }), empty)), { bestOverall: false, bestRank: false, championship: false });
  deq(json(V.recordUpdates(playUntil(1, (s) => s.pending.type === 'spin'), empty)), { bestOverall: false, bestRank: false, championship: false });
  assert.throws(() => V.recordUpdates(null, empty), /状態/);
  // records がなくても落ちない（空と同じ扱い）
  deq(json(V.recordUpdates(resultState(), null)), { bestOverall: true, bestRank: false, championship: false });
});

test('V9：入団した周回の総合は保存データと同じ値で比べる（丸め方が揃う）', () => {
  const st = core.sim.playOne({ seed: 2, mode: 'normal' }, C);
  if (!st.saved) return; // 引退で終わった seed（この seed は入団だが、念のため）
  const records = S.rosterRecords([st.saved]);
  assert.equal(records.bestOverall, st.saved.overall);
  // 同じ周回をもう一度比べると「超えていない」＝ 丸めのずれで誤って更新にならない
  assert.equal(V.recordUpdates(st.state, records).bestOverall, false);
});

test('V9：大会の最高の段の数え方が、state（recordUpdates）と保存データ（rosterRecords）で揃う', () => {
  // そろっていないと「更新！」を出した周回を保存したあと、名鑑の通算と食い違う
  let checked = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const r = core.sim.playOne({ seed, mode: 'normal' }, C);
    if (!r.saved) continue;
    const fromSaved = S.rosterRecords([r.saved]).championships;
    // その周回の通算を、recordUpdates のしきい値を上げながら割り出す
    let n = 0;
    while (V.recordUpdates(r.state, { count: 1, bestOverall: Infinity, bestRank: 1, championships: n }).championship) n++;
    assert.equal(n, fromSaved, 'seed ' + seed);
    checked++;
  }
  assert.ok(checked >= 50, '入団した周回の数: ' + checked);
});

test('V9：titles・recordUpdates・rosterRecords は state と名鑑を変えない', () => {
  const st = joinedState({ draftRank: 1, statValue: 91, genius: true });
  const roster = [makeSaved(C, { id: 'pa0000001' })];
  const b1 = json(st);
  const b2 = json(roster);
  const records = S.rosterRecords(roster);
  V.titles(st);
  V.recordUpdates(st, records);
  deq(json(st), b1);
  deq(json(roster), b2);
});
