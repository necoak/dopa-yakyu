'use strict';
// T-007：src/engine/config.js が読み込めて、企画書の表と矛盾しないことを確かめる。
// 注意：config は vm の別コンテキストで作られるので、deepStrictEqual でオブジェクトどうしを比べない
// （プロトタイプが違って失敗する）。値は JSON か個別の比較で確かめる。
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, readOrder } = require('./helpers/load-engine.js');

const EPS = 1e-9;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const json = (v) => JSON.parse(JSON.stringify(v));
const logistic = (x, k) => 1 / (1 + Math.exp(-x / k));

const Dopa = loadEngine();
const C = Dopa.config;

test('order.json で config.js は namespace.js の次に読まれる', () => {
  const order = readOrder();
  assert.equal(order[0], 'namespace.js');
  assert.equal(order[1], 'config.js');
});

test('Dopa.config と Dopa.createConfig が登録されている', () => {
  assert.equal(typeof C, 'object');
  assert.equal(typeof Dopa.createConfig, 'function');
  assert.equal(typeof Dopa.configPatches.reference, 'object');
});

test('数値はすべて有限の数（NaN や Infinity がない）', () => {
  const bad = [];
  (function walk(v, at) {
    if (typeof v === 'number' && !Number.isFinite(v)) bad.push(at);
    else if (v !== null && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], at + '.' + k);
  })(C, 'config');
  assert.deepEqual(bad, []);
});

test('年表：小1〜高3で12スピン、最長18スピン', () => {
  const s = C.timeline.stages;
  assert.equal(sum(C.timeline.commonStages.map((k) => s[k].spins)), 12);
  assert.equal(C.timeline.minSpins, 12);
  const routes = [
    ['high'],
    ['high', 'university'],
    ['high', 'university', 'workUniv'],
    ['high', 'workHigh'],
  ].map((r) => 9 + sum(r.map((k) => s[k].spins)));
  assert.deepEqual(routes, [12, 16, 18, 17]); // 企画書：ルートごとの結果のスピン数（M9、D-075：高卒社会人は最長5年で17）
  assert.equal(Math.max(...routes), C.timeline.maxSpins);
  // M15（Y2、D-168 (1)）：小学の大会はレギュラーなら小1から毎年（M14 までは小6のみ。参照モードは小6のみのまま）
  assert.deepEqual(json(s.elementary.tournamentYears), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(json(Dopa.createConfig(Dopa.configPatches.reference).timeline.stages.elementary.tournamentYears), [6]);
  assert.equal(s.elementary.chooseSchool, false);
  for (const k of ['junior', 'high', 'university', 'workHigh', 'workUniv']) {
    assert.equal(s[k].chooseSchool, true, k);
    assert.equal(s[k].tournamentYears.length, s[k].spins, k + ' は毎年大会');
  }
});

test('スロットの役：7種類、確率の合計が100%、伸びの範囲が企画書どおり', () => {
  const o = C.slot.outcomes;
  assert.equal(o.length, 7);
  assert.ok(Math.abs(sum(o.map((x) => x.prob)) - 1) < EPS);
  assert.deepEqual(json(o.map((x) => [x.min, x.max, x.prob])), [
    [0, 0, 0.12], [1, 1, 0.38], [2, 3, 0.30], [4, 5, 0.13], [6, 8, 0.05], [10, 12, 0.018], [15, 20, 0.002],
  ]);
  for (const x of o) assert.ok(Number.isInteger(x.min) && Number.isInteger(x.max) && x.min <= x.max);
  const ids = o.map((x) => x.id);
  assert.equal(ids.indexOf(C.slot.doubleOrBetterFrom), 3);
  assert.equal(ids.indexOf(C.slot.tripleOrBetterFrom), 4);
  assert.equal(ids.indexOf(C.slot.homeRunOrBetterFrom), 5);
  assert.equal(C.slot.reels.batter, C.player.stats.batter.length);
  assert.equal(C.slot.reels.pitcher, C.player.stats.pitcher.length);
});

test('成長型：出現率の合計が100%、全段階に倍率がある', () => {
  const g = C.growthTypes;
  assert.ok(Math.abs(sum(Object.values(g).map((t) => t.prob)) - 1) < EPS);
  const periods = new Set(Object.values(C.timeline.growthPeriodOfStage));
  for (const t of Object.values(g)) {
    for (const p of periods) assert.equal(typeof t.mult[p], 'number', t.label + ' ' + p);
  }
  assert.equal(g.normal.mult.work, 0.7); // 社会人での成長倍率は普通0.7倍
  assert.equal(g.early.mult.work, 0.4); // 早熟0.4倍
});

test('モードと天才型：3モードがそろい、天才型の表どおり', () => {
  assert.deepEqual(Object.keys(C.modes), ['normal', 'easy', 'veryEasy']);
  assert.deepEqual(Object.keys(C.genius), Object.keys(C.modes));
  assert.deepEqual(json(C.genius.normal), { prob: 0.02, initialBonus: 10, tripleOrBetterMult: 1.5, startingRareCount: 1 });
  assert.deepEqual(json(C.genius.veryEasy), { prob: 0.2, initialBonus: 5, tripleOrBetterMult: 1.2, startingRareCount: 1 });
  // M14 の X4（T-1405、D-152 (1)）：能力の上限は全モード100（前は接待85・超接待75で、超接待はSに届かなかった）。
  // キーは残す（D-149 (2)）。参照モードは M13 までの85・75のまま（D-149 (1)）
  for (const m of Object.keys(C.modes)) assert.equal(C.modes[m].statCap, C.stats.max, m);
  const R = Dopa.createConfig(Dopa.configPatches.reference);
  assert.deepEqual([R.modes.easy.statCap, R.modes.veryEasy.statCap], [85, 75]);
  assert.ok(R.modes.veryEasy.statCap < C.stats.ranks.find((r) => r.rank === 'S').min, '参照モードの超接待の上限はSに届かない');
});

test('ランクの境目：SS〜Gの9段階で、下限が降順、最後は0（SS は M14 の X5。101以上）', () => {
  const r = C.stats.ranks;
  assert.deepEqual(json(r.map((x) => x.rank)), ['SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F', 'G']);
  assert.deepEqual(json(r.map((x) => x.min)), [101, 80, 70, 60, 50, 40, 30, 20, 0]);
  assert.equal(C.slot.highStatThreshold, r[1].min, '伸びが半分になるのは S（80）から');
  assert.equal(r[0].min, C.stats.max + 1, 'SS は100を超えた数値（切り捨てて101以上）');
});

test('球速の表示：数値100で160km/h、突破の上限（120）で最大の170km/h（既定の段階＝高校以降の式。M14 の X5）', () => {
  const vel = C.player.velocity;
  const v = vel.byStage[vel.defaultStage];
  assert.equal(v.base + C.stats.max * v.per, 160);
  assert.equal(v.base + C.breakthrough.cap * v.per, v.cap);
  assert.equal(v.cap, 170);
});

test('球速の能力（player.velocity.stat。T-1110）：投手の能力項目の1つで、成績の表の values が null の能力と同じ', () => {
  const stat = C.player.velocity.stat;
  assert.ok(C.player.stats.pitcher.includes(stat), stat);
  const nullValues = Object.keys(C.slot.reelStats.byStat).filter((k) => C.slot.reelStats.byStat[k].values === null);
  assert.deepEqual(nullValues, [stat]);
  // 旧キーは消した（球速のことは player.velocity だけに置く）
  assert.equal(C.stats.velocityDisplay, undefined);
});

test('ポジション：+5の能力はその区分の能力項目にある', () => {
  const p = C.player;
  for (const [id, pos] of Object.entries(p.positions)) {
    if (pos.kind === 'pitcher') continue;
    assert.equal(pos.bonusStats.length, 2, id);
    for (const s of pos.bonusStats) assert.ok(p.stats.batter.includes(s), id + ' ' + s);
  }
  for (const st of Object.values(p.pitcherStyles)) {
    for (const s of st.bonusStats) assert.ok(p.stats.pitcher.includes(s));
  }
});

test('特殊能力：〇〇の才は全11能力にあり、レア6種とマイナス4種、持てる数の上限なし（M16 の Q4。参照モードは5つ）', () => {
  const all = [...C.player.stats.batter, ...C.player.stats.pitcher];
  assert.equal(all.length, 11);
  assert.deepEqual(Object.keys(C.abilities.talent.names).sort(), [...all].sort());
  assert.equal(Object.keys(C.abilities.rare).length, 6);
  assert.equal(Object.keys(C.abilities.minus).length, 4);
  for (const a of Object.values(C.abilities.rare)) assert.equal(a.scout, 1);
  for (const a of Object.values(C.abilities.minus)) assert.equal(a.scout, -1);
  assert.equal(C.abilities.talent.scout, 0.5);
  // M16（T-1601、D-186）：上限なし（null）。参照モードは M15 の値の5
  assert.equal(C.abilities.maxCount, null);
  assert.equal(Dopa.createConfig(Dopa.configPatches.reference).abilities.maxCount, 5);
  const labels = [
    ...Object.values(C.abilities.talent.names),
    ...Object.values(C.abilities.rare).map((a) => a.label),
    ...Object.values(C.abilities.minus).map((a) => a.label),
  ];
  assert.equal(new Set(labels).size, labels.length, '名前が重複しない');
});

test('レギュラー：普通は基準−5、強豪は基準+10（企画書のレギュラーの表）', () => {
  const s = C.schools;
  const expected = { junior: [30, 25, 40], high: [40, 35, 50], university: [52, 47, 62], workHigh: [42, 37, 52], workUniv: [60, 55, 70] };
  for (const [k, [base, pub, elite]] of Object.entries(expected)) {
    assert.equal(s.regularBase[k], base, k);
    assert.equal(base + s.types.public.regularOffset, pub, k);
    assert.equal(base + s.types.elite.regularOffset, elite, k);
  }
  // レギュラーの確率の形：ちょうどで50%、+5で約85%、−5で約15%
  const k = s.regularLogisticScale;
  assert.equal(logistic(0, k), 0.5);
  assert.ok(Math.abs(logistic(5, k) - 0.85) < 0.02);
  assert.ok(Math.abs(logistic(-5, k) - 0.15) < 0.02);
});

test('進学先：候補は4種類すべて（普通・急成長新設・無名・強豪の順。M15 の Y3）、全種類に段階ごとの呼び名がある', () => {
  const s = C.schools;
  // M15（Y3、D-169）：offerOrder の並びで4つ（M14 までの「普通+ランダム2」は参照モード）
  assert.equal(s.offerCount, 4);
  assert.deepEqual(json(s.offerOrder), ['public', 'rising', 'poor', 'elite']);
  assert.equal(s.offerOrder.length, s.offerCount);
  assert.deepEqual(json([...s.offerOrder].sort()), json([s.alwaysOffered, ...s.randomOfferTypes].sort()));
  assert.equal(s.randomOfferTypes.length, 3);
  for (const t of [s.alwaysOffered, ...s.randomOfferTypes]) {
    assert.ok(s.types[t], t);
    assert.ok(Array.isArray(C.tournament.dist[t]), t);
    for (const p of ['junior', 'high', 'university', 'work']) assert.equal(typeof s.names[t][p], 'string', t + ' ' + p);
  }
  assert.equal(s.types.elite.growthOut, 0.3); // D-009（M9：ベンチ外の倍率は growthOut）
  assert.equal(s.types.elite.growthBench, 0.9); // M9（D-074）：強豪のベンチ入り
  assert.equal(s.types.rising.tournamentFromYear, 3);
});

test('貧乏校の当たり年：5段階（M15 の Y4）、確率の合計が100%、超接待の確率も合計100%で同じ長さ', () => {
  const l = C.schools.poorLuck;
  assert.ok(Math.abs(sum(l.map((x) => x.prob)) - 1) < EPS);
  // M15（Y4、D-167 (2)・D-170）：識別子と並び（値は T-1503 の調整で動くので、形だけを見る）
  assert.deepEqual(json(l.map((x) => x.id)), ['jackpot', 'good', 'normal', 'bust', 'bigBust']);
  assert.deepEqual(json(l.map((x) => x.zone)), [true, false, false, false, false]);
  for (let i = 0; i + 1 < l.length; i++) assert.ok(l[i].growthMult > l[i + 1].growthMult, '倍率は上の段ほど大きい: ' + l[i].id);
  const probs = C.modes.veryEasy.luck.poorLuckProbs;
  assert.equal(probs.length, l.length);
  assert.ok(Math.abs(sum(probs) - 1) < EPS);
  // 通常・接待は寄せない（luck のキーなし。D-171）
  assert.equal(C.modes.normal.luck, undefined);
  assert.equal(C.modes.easy.luck, undefined);
});

test('大会：5段階、学校ごとの確率の合計が100%', () => {
  const t = C.tournament;
  assert.equal(t.tiers.length, 5);
  assert.deepEqual(json(t.tiers.map((x) => [x.growth, x.scout])), [[0, 0], [1, 1], [2, 2], [4, 3], [7, 5]]);
  for (const [k, d] of Object.entries(t.dist)) {
    assert.equal(d.length, t.tiers.length, k);
    assert.ok(Math.abs(sum(d) - 1) < EPS, k + ' の合計');
  }
  assert.equal(t.tiers[t.tiers.length - 1].growth * t.upset.growthMult, 14); // 下剋上の全国優勝は+14
});

test('チームメイト：上限なし（M16 の Q2。参照モードは+15%）、B評価3人で大会の倍率が約1.4倍、+15%で約1.6倍', () => {
  const tm = C.teammates;
  assert.equal(tm.maxCount, 3);
  // M16（T-1601、D-184）：上限なし（null）。参照モードは M15 の値の 0.15（S 評価3人と同じ）
  assert.equal(tm.bonusCap, null);
  const refTm = Dopa.createConfig(Dopa.configPatches.reference).teammates;
  assert.ok(Math.abs(refTm.bonusByRank.S * 3 - refTm.bonusCap) < EPS);
  const mult = (b) => 1 + tm.tournament.perBonus * b;
  assert.ok(Math.abs(mult(tm.bonusByRank.B * 3) - 1.4) < 0.05);
  assert.ok(Math.abs(mult(0.15) - 1.6) < EPS);
  for (const r of C.stats.ranks) assert.equal(typeof tm.bonusByRank[r.rank], 'number', r.rank);
  assert.deepEqual(json(tm.inherit), { baseProb: 0.15, samePositionAdd: 0.1, highSchoolDraftedAdd: 0.05, maxPerTeammate: 1 });
  // D-053：指名されなかった選手は保存しないので、指名漏れの −5 はない
  assert.deepEqual(json(tm.potentialAdjust), { high: 8, university: 3, workHigh: 3, workUniv: 0 });
});

test('ドラフト：ラインと年齢が企画書どおり、確率の形と指名順位（D-002・D-055）', () => {
  const d = C.draft;
  // T-501 で調整（D-045）。高卒社会人（21歳）は T-910 の調整1回目で 73 → 75（D-078 (6)）。
  // T-1503（M15 の調整、D-173 (2)）：高卒社会人 75 → 78、大学 81 → 84、大卒社会人 86 → 90（高校 77 はそのまま）
  // T-1603（M16 の調整、D-188 (3)）：高卒社会人 78 → 80、大学 84 → 86、大卒社会人 90 → 92（高校 77 はそのまま）
  assert.deepEqual(json(d.lines), { high: 77, workHigh: 80, university: 86, workUniv: 92 });
  // M9（D-077・D-078）：22歳・23歳のライン（T-910 の調整1回目で 76・79 → 82・88、T-916〔D-085 の P1 案B〕で23歳 88 → 86、
  // T-1503 で 85・89、T-1603 で 87・91。23歳は大卒社会人24歳のラインより高くしない）
  assert.deepEqual(json(d.linesByAge), { workHigh: { 22: 87, 23: 91 } });
  assert.ok(d.linesByAge.workHigh[23] <= d.lines.workUniv, '高卒社会人23歳のラインは大卒社会人24歳以下（T-916）');
  assert.deepEqual(json(d.ages), { high: 18, workHigh: 21, university: 22, workUniv: 24 });
  assert.equal(d.universityThreshold, 50);
  assert.ok(Math.abs(logistic(5, d.logisticScale) - 0.9) < 0.03);
  assert.ok(Math.abs(logistic(-5, d.logisticScale) - 0.1) < 0.03);
  const m = d.rankTiers.map((x) => x.minMargin);
  // D-055：育成はなく、−1 未満（−3 未満を含む）はすべて6位（minMargin が null の行）
  assert.deepEqual(json(m), [8, 5, 3, 1, -1, null]);
  assert.deepEqual(json(d.rankTiers.map((x) => x.rank)), [1, 2, 3, 4, 5, 6]);
  // D-057：球団はない。D-055：育成の表示名もない
  assert.equal(d.teams, undefined);
  assert.equal(d.developmentLabel, undefined);
  for (const k of Object.keys(d.lines)) assert.equal(C.timeline.stages[k].draft, k);
  assert.deepEqual(json([C.modes.normal, C.modes.easy, C.modes.veryEasy].map((x) => x.draftLineShift)), [0, -10, -18]); // T-501 で調整（D-045）。接待は T-1405 で −12 → −8（M14 の X4、D-152）、T-1503 で −8 → −10（I2）
});

test('ドラフトのあとの選択（D-054）と入団時の伸び（D-056、仮の値）。参照モードは伸び0', () => {
  const d = C.draft;
  assert.deepEqual(json(d.choices), { drafted: ['join', 'refuse'], undrafted: ['retire', 'continue'] });
  assert.deepEqual(json(d.joinBonusByRank), [3, 2, 2, 1, 1, 1]);
  assert.equal(d.joinBonusByRank.length, d.rankTiers.length);
  const ref = Dopa.createConfig(Dopa.configPatches.reference);
  assert.deepEqual(json(ref.draft.joinBonusByRank), [0, 0, 0, 0, 0, 0]);
  // 見本の状態を探す回数（docs/api.md 12節）
  assert.ok(Number.isInteger(C.sim.fixtureSearchMax) && C.sim.fixtureSearchMax >= 10);
});

test('保存の上限は100人（M14 の X1・D-153。D-058 の20人から変更）', () => {
  assert.equal(C.save.maxPlayers, 100);
  assert.equal(C.save.storageKey, 'dopadama.v1');
});

test('config は深く凍結されていて、テストから書き換えられない', () => {
  assert.ok(Object.isFrozen(C));
  assert.ok(Object.isFrozen(C.slot.outcomes));
  assert.ok(Object.isFrozen(C.slot.outcomes[0]));
  assert.ok(Object.isFrozen(C.schools.types.elite));
  assert.throws(() => { C.slot.outcomes[0].prob = 1; }, { name: 'TypeError' });
  assert.throws(() => { C.modes.normal.statCap = 999; }, { name: 'TypeError' });
  assert.throws(() => { C.tournament.dist.elite.push(0); }, { name: 'TypeError' });
  assert.equal(C.slot.outcomes[0].prob, 0.12);
});

test('createConfig：差分を重ねた別の config を作れ、既定値は変わらない', () => {
  const ref = Dopa.createConfig(Dopa.configPatches.reference);
  assert.equal(ref.schools.types.elite.growthOut, 0.5); // D-009 参照モード（M9：growthOut に移した）
  assert.equal(ref.teammates.tournament.normalize, 'renormalize');
  assert.equal(ref.scout.noTournamentAddsSchoolScout, false); // D-016 参照モード
  assert.equal(C.scout.noTournamentAddsSchoolScout, true);
  assert.equal(C.scout.noTournamentPenalty, -3);
  assert.equal(ref.schools.types.elite.growthRegular, 1.4); // 触っていない値は残る
  assert.equal(C.schools.types.elite.growthOut, 0.3);
  assert.ok(Object.isFrozen(ref.schools.types.elite));
  assert.notEqual(ref, C);

  // 複数の差分を順に重ねる。配列は丸ごと置き換え
  const two = Dopa.createConfig(Dopa.configPatches.reference, { draft: { lines: { high: 70 } }, tournament: { dist: { poor: [0.7, 0.2, 0.07, 0.025, 0.005] } } });
  assert.equal(two.draft.lines.high, 70);
  assert.equal(two.draft.lines.university, ref.draft.lines.university); // 触っていないラインは前の差分（参照モード）のまま
  assert.equal(two.schools.types.elite.growthOut, 0.5);
  assert.deepEqual(json(two.tournament.dist.poor), [0.7, 0.2, 0.07, 0.025, 0.005]);

  // 既定値にないキーは書き間違いとしてエラー
  assert.throws(() => Dopa.createConfig({ draft: { lnes: {} } }), /draft\.lnes/);
  // 引数なしは既定値と同じ内容
  assert.equal(JSON.stringify(Dopa.createConfig()), JSON.stringify(C));
});

test('参照モードは T-501 で調整した値を調整前の値（参照シミュレーションの値）に戻す（D-045）', () => {
  const ref = Dopa.createConfig(Dopa.configPatches.reference);
  assert.deepEqual(json(ref.draft.lines), { high: 71, workHigh: 68, university: 75, workUniv: 79 });
  assert.deepEqual(json([ref.modes.normal, ref.modes.easy, ref.modes.veryEasy].map((x) => x.draftLineShift)), [0, -10, -16]);
  assert.equal(ref.schools.types.rising.growthRegular, 1.2);
  assert.equal(ref.schools.types.rising.growthBench, 1.2);
  assert.deepEqual(json(ref.tournament.dist.rising), [0.5, 0.32, 0.14, 0.03, 0.01]);
  assert.deepEqual(json(ref.schools.poorLuck.map((x) => [x.prob, x.growthMult, x.zone])), [[0.15, 1.8, true], [0.45, 1, false], [0.4, 0.6, false]]);
  // M15（D-170）：参照モードは M14 までの3段階（識別子 jackpot・normal・bust）のまま
  assert.deepEqual(json(ref.schools.poorLuck.map((x) => x.id)), ['jackpot', 'normal', 'bust']);
  // 既定値（本番値）は調整後のまま
  assert.equal(C.draft.lines.high, 77);
  assert.equal(C.schools.types.rising.growthRegular, 1.3);
});

test('参照モードは M15 で変えた値を M14 の値に固定する（D-169 (4)・D-171 (6)・D-172 (2)）', () => {
  const ref = Dopa.createConfig(Dopa.configPatches.reference);
  assert.equal(ref.schools.offerCount, 3);
  assert.equal(ref.schools.offerOrder, null);
  assert.equal(ref.schools.regularBaseByYear, null);
  assert.equal(ref.schools.regularLogisticScaleByStage, null);
  assert.equal(ref.schools.benchOffsetByStage, null);
  assert.equal(ref.schools.types.kids.tournamentFromYear, 6);
  assert.deepEqual(json(ref.timeline.stages.elementary.tournamentYears), [6]);
  assert.equal(ref.modes.veryEasy.luck, null);
  // 既定値（本番値）は M15 の値
  assert.equal(C.schools.offerCount, 4);
  assert.equal(C.schools.types.kids.tournamentFromYear, 1);
  assert.equal(C.schools.types.kids.benchTournamentFromYear, 6);
  assert.ok(C.modes.veryEasy.luck);
});

test('参照モードの差分は凍結されていて書き換えられない', () => {
  assert.ok(Object.isFrozen(Dopa.configPatches.reference.schools.types.elite));
  assert.throws(() => { Dopa.configPatches.reference.schools.types.elite.growthBench = 1; }, { name: 'TypeError' });
});
