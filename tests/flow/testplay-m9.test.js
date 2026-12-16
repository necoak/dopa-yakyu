'use strict';
// T-920（M9 の追加：テストプレイの反映のエンジンの部分、T-918 の受け入れ）の通しプレイの検査。
// 企画書「画面構成・UI ＞ テストプレイの反映（M9）」U2・U4・U5・U7・U8・U9・U10・U11、D-080〜D-082、docs/api.md 8・9・10・16節。
//
// tests/engine/m9-testplay.test.js（dev-engine）とは別に、通しプレイで次を確かめる。期待する値は企画書・api.md から書き写した
// もの（注目度の段 0.95・0.5・0.1、ドラフトの学年と年齢、進学先の確認 0.2、大学進学の目安 50 など）で、config を読み替えただけにしない。
//   1. spin の stage・year・grade・role が、直前の yearStarted と YearRecord（立場）と同じ。regularCheck の prevRole が
//      「同じ段階の前の年の立場」（段階の最初の年は null）。multInfo が multParts・state と矛盾しない
//   2. growthBreakdown の数のある行の積が spin.mult と 1e-9 以内で一致。行の並び・名前・文
//   3. reelLine：ベンチ外は全リール「練習 ＜格＞」で試合の成績が出ない。球速の「最速更新」は km/h が上がったときだけ
//   4. scoutOutlook：どの局面の state でも、独立に書いたモデル（次のドラフトの学年・年齢・null になる局面）と一致。
//      注目度の段の境目は、総合を動かして確かめる。draft 局面ではあとの draft イベントの chance と一致
//   5. 進学先：学校の種類の呼び名が label と同じ、貧乏の社会人だけ「〇〇クラブ」、roleWarning が roleChances と一致
//   6. 全特殊能力の説明、gainNote、gradeShortLabel、stageWords
//
// 回数：DOPA_FLOW_N（既定 600）、最初のシード：DOPA_FLOW_SEED（既定 400000）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, playThrough, makeRand, json } = require('./helpers.js');

const Dopa = loadEngine();
const C = Dopa.config;
const V = Dopa.view;
const E = Dopa.engine;
const MODES = Object.keys(C.modes);
const COMBOS = [];
for (const mode of MODES) for (const kind of ['batter', 'pitcher']) for (const policy of ['smart', 'random']) COMBOS.push({ mode, kind, policy });

const N = Math.max(1, parseInt(process.env.DOPA_FLOW_N, 10) || 600);
const SEED0 = Number.isInteger(parseInt(process.env.DOPA_FLOW_SEED, 10)) ? parseInt(process.env.DOPA_FLOW_SEED, 10) : 400000;

// 企画書・D-082 から書き写した値
const OUTLOOK = [
  { id: 'sure', label: '当確', min: 0.95 },
  { id: 'strong', label: '有力', min: 0.5 },
  { id: 'watch', label: '注目', min: 0.1 },
  { id: 'none', label: '圏外', min: 0 },
];
const levelOf = (chance) => OUTLOOK.find((l) => chance >= l.min);
// ドラフトのある段階（企画書「進路とドラフト」）。高卒社会人は3・4・5年目の終わり、年齢は 21・22・23 歳
const DRAFTS = {
  high: { kind: 'high', years: [3], age: (y) => 18 },
  university: { kind: 'university', years: [4], age: (y) => 22 },
  workHigh: { kind: 'workHigh', years: [3, 4, 5], age: (y) => 21 + (y - 3) },
  workUniv: { kind: 'workUniv', years: [2], age: (y) => 24 },
};
const ROLE_LABEL = { regular: 'レギュラー', bench: 'ベンチ入り', out: 'ベンチ外' };
const WARN_BELOW = 0.2;

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' ' + a + ' / ' + b);
const multText = (m) => '×' + String(Math.round(m * 100) / 100);

// 独立に書いた scoutOutlook のモデル（api.md 9節）
function modelOutlook(state) {
  if (state.phase === 'result' || !state.career || state.career.stages.length === 0) return null;
  const stage = state.career.stage;
  const spec = DRAFTS[stage];
  if (!spec) return null;
  let year;
  if (state.phase === 'draft') year = state.pending.year;
  else {
    const rec = state.career.stages[state.career.stages.length - 1];
    const taken = rec.drafts.map((d) => d.year);
    year = spec.years.find((y) => y >= state.career.year && !taken.includes(y));
    if (year === undefined) return null;
  }
  return { stage, kind: spec.kind, year, age: spec.age(year) };
}

function checkOutlook(state, stats, label) {
  const got = E.scoutOutlook(state);
  const want = modelOutlook(state);
  if (want === null) {
    assert.equal(got, null, label + ' phase ' + state.phase + ' stage ' + (state.career && state.career.stage) + ' year ' + (state.career && state.career.year) + ': null のはず');
    stats.outlookNull++;
    return null;
  }
  assert.notEqual(got, null, label + ' phase ' + state.phase + ' stage ' + want.stage + ' year ' + want.year + ': null でないはず');
  assert.equal(got.stage, want.stage);
  assert.equal(got.draftKind, want.kind);
  assert.equal(got.year, want.year, label + ' 次のドラフトの学年');
  assert.equal(got.age, want.age, label + ' 次のドラフトの年齢');
  if (state.phase === 'draft') {
    assert.equal(got.year, state.pending.year);
    assert.equal(got.age, state.pending.age);
    assert.equal(got.draftKind, state.pending.kind);
  }
  const total = E.scoutBreakdown(state).total;
  near(got.chance, E.draftChance(total, want.kind, state.mode, want.age), 1e-12, label + ' chance は draftChance と同じ');
  assert.ok(got.chance >= 0 && got.chance <= 1);
  const lv = levelOf(got.chance);
  assert.equal(got.level, lv.id, label + ' 注目度の段 chance=' + got.chance);
  assert.equal(got.label, lv.label);
  if (want.stage === 'high') {
    assert.ok(got.university && got.university.threshold === 50, '大学進学の目安は総合50');
    near(got.university.overall, V.overall(state.player.stats), 1e-12, 'university.overall');
    assert.equal(got.university.reached, got.university.overall >= 50, 'university.reached');
    stats.univReached[got.university.reached ? 1 : 0]++;
  } else assert.equal(got.university, null, '高校以外は大学進学の目安がない（' + want.stage + '）');
  stats.outlook[got.level]++;
  stats.outlookStage[want.stage] = (stats.outlookStage[want.stage] || 0) + 1;
  return got;
}

function checkBreakdown(e, stage, stats) {
  const bd = V.growthBreakdown(e);
  assert.equal(bd.mult, e.mult);
  const ids = bd.rows.map((r) => r.id);
  assert.deepEqual(json(ids), ['school', 'growthType', 'mode', 'teammates'].concat(e.zone ? ['zone'] : []), '内訳の行の並び');
  let prod = 1;
  for (const r of bd.rows) {
    if (r.id === 'zone') {
      assert.equal(r.mult, null, 'ゾーンの行は倍率でない');
      assert.ok(/特大以上/.test(r.text) && r.text.includes('2.5'), 'ゾーンの文: ' + r.text);
      continue;
    }
    assert.equal(typeof r.mult, 'number');
    assert.ok(r.mult > 0 && Number.isFinite(r.mult));
    assert.equal(r.text, multText(r.mult), r.id + ' の text');
    assert.ok(/^×\d+(\.\d{1,2})?$/.test(r.text));
    assert.ok(typeof r.label === 'string' && r.label.length > 0);
    prod *= r.mult;
  }
  near(prod, e.mult, 1e-9, '内訳の積 = spin.mult');
  const byId = Object.fromEntries(bd.rows.map((r) => [r.id, r]));
  const info = e.multInfo;
  // 学校と立場
  const head = V.schoolTypeLabel(info.schoolType, e.stage);
  assert.ok(byId.school.label.startsWith(head), '学校の行は学校の種類の呼び名で始まる: ' + byId.school.label + ' / ' + head);
  if (info.poorLuck) {
    const luckLabel = C.schools.poorLuck.find((x) => x.id === info.poorLuck).label; // M15：5段階の名前（config）
    assert.equal(byId.school.label, head + '・' + luckLabel);
    assert.ok(!byId.school.label.includes(ROLE_LABEL[info.role]), '貧乏校は立場でなく運の名前');
    stats.poorLabels[info.poorLuck]++;
  } else {
    assert.equal(byId.school.label, head + '・' + ROLE_LABEL[info.role]);
  }
  near(byId.school.mult, e.multParts.school, 0);
  // 成長型（名前は出さない）
  assert.equal(byId.growthType.label, '成長型');
  for (const t of Object.values(C.growthTypes)) assert.ok(!byId.growthType.label.includes(t.label), '成長型の名前を出さない');
  if (info.plateau !== 0) {
    assert.equal(byId.growthType.note, '伸び悩み −0.1');
    near(byId.growthType.mult, info.growthTypeBase - 0.1, 1e-12);
    stats.plateau++;
  } else assert.equal(byId.growthType.note, null);
  assert.equal(byId.mode.label, 'モード（' + { normal: '通常', easy: '接待', veryEasy: '超接待' }[info.mode] + '）');
  near(byId.mode.mult, { normal: 1, easy: 0.87, veryEasy: 0.70 }[info.mode], 1e-12, 'モードの成長の補正');
  assert.equal(byId.teammates.label, 'チームメイト ' + V.bonusText(info.teammateBonus));
  near(byId.teammates.mult, 1 + info.teammateBonus, 1e-12);
  if (info.teammateBonus > 0) stats.withMates++;
  if (e.zone) stats.zoneRows++;
}

test('通しプレイ（M9 の追加の検査）：spin の stage・year・grade・role・multInfo、prevRole、内訳の積、ベンチ外のリール、球速、注目度、進学先', () => {
  const rand = makeRand(920920);
  const stats = {
    runs: 0, spins: 0, prevRole: { first: 0, same: 0, changed: 0 }, roles: { regular: 0, bench: 0, out: 0 },
    outlook: { sure: 0, strong: 0, watch: 0, none: 0 }, outlookNull: 0, outlookStage: {}, univReached: [0, 0], outlookDraftCross: 0,
    poorLabels: { jackpot: 0, good: 0, normal: 0, bust: 0, bigBust: 0 }, plateau: 0, withMates: 0, zoneRows: 0,
    practiceLines: 0, velocityUp: 0, velocityGainSame: 0, velocityNoGain: 0, otherLines: 0,
    offers: 0, clubs: 0, warn: 0, nonWarn: 0, workOffers: 0,
  };
  const pool = [];
  for (let i = 0; i < N; i++) {
    const combo = COMBOS[i % COMBOS.length];
    const seed = SEED0 + i;
    const want = pool.length > 0 ? rand.int(0, Math.min(3, pool.length)) : 0;
    const mates = [];
    const copy = pool.slice();
    while (mates.length < want) mates.push(copy.splice(rand.int(0, copy.length - 1), 1)[0]);
    const pre = [];
    const r = playThrough(Dopa, {
      seed, mode: combo.mode, kind: combo.kind, policy: combo.policy, teammates: json(mates),
      beforeStep: (st, action) => pre.push({ state: st, action }),
    });
    if (r.state.result) pool.push(r.state.result);
    if (pool.length > 20) pool.shift();
    stats.runs++;
    const position = r.state.player.position;
    const label = 'seed ' + seed;

    // ---- 1. イベントの列（spin・regularCheck）
    const records = r.state.career.stages;
    let stageIdx = -1;
    let lastYS = null;
    let checkedForYear = null;
    const events = r.log.flatMap((l) => l.events);
    for (const e of events) {
      if (e.type === 'stageStarted') stageIdx++;
      if (e.type === 'yearStarted') {
        lastYS = e;
        checkedForYear = null;
      }
      if (e.type === 'regularCheck') {
        assert.equal(e.stage === undefined || e.stage === records[stageIdx].stage, true);
        const rec = records[stageIdx];
        const year = lastYS.year;
        const prev = year === 1 ? null : rec.years[year - 2].role;
        assert.equal(e.prevRole, prev, label + ' ' + rec.stage + ' ' + year + '年目の prevRole');
        assert.equal(e.role, rec.years[year - 1].role, 'regularCheck.role は YearRecord.role');
        if (prev === null) stats.prevRole.first++;
        else if (prev === e.role) stats.prevRole.same++;
        else stats.prevRole.changed++;
        // 一度レギュラーを取れば段階の終わりまで外れないので、regularCheck が出る年の前の年はレギュラーでない
        if (prev !== null) assert.notEqual(prev, 'regular', 'レギュラーの翌年に regularCheck は出ない');
        checkedForYear = year;
      }
      if (e.type === 'spin') {
        stats.spins++;
        const rec = records[stageIdx];
        assert.equal(e.stage, rec.stage);
        assert.equal(e.stage, lastYS.stage);
        assert.equal(e.year, lastYS.year, label + ' spin.year は直前の yearStarted');
        assert.equal(e.grade, lastYS.grade, label + ' spin.grade は直前の yearStarted');
        assert.equal(e.grade, V.gradeLabel(rec.stage, e.year));
        const yr = rec.years[e.year - 1];
        assert.equal(e.role, yr.role, label + ' spin.role は YearRecord.role');
        if (checkedForYear !== e.year) assert.equal(e.role, 'regular', 'regularCheck がない年はレギュラー');
        stats.roles[e.role]++;
        const m = e.multInfo;
        assert.equal(m.role, e.role);
        assert.equal(m.schoolType, rec.school.type);
        assert.equal(m.poorLuck, rec.school.type === 'poor' ? yr.luck : null, 'poorLuck は貧乏校だけ');
        if (rec.school.type === 'poor') assert.ok(['jackpot', 'good', 'normal', 'bust', 'bigBust'].includes(m.poorLuck));
        assert.equal(m.zone, e.zone);
        assert.equal(m.mode, combo.mode);
        assert.equal(m.growthType, r.state.player.growthType);
        near(m.growthTypeBase + m.plateau, e.multParts.growthType, 1e-12);
        near(1 + m.teammateBonus, e.multParts.teammates, 1e-12);
        near(m.teammateBonus, r.state.teammateBonus, 1e-12, 'multInfo.teammateBonus');
        assert.ok(m.plateau === 0 || m.plateau === -0.1);
        // ---- 2. 内訳
        checkBreakdown(e, rec.stage, stats);
        // ---- 3. リールの「今年の成績」
        for (const reel of e.reels) {
          const line = V.reelLine(reel, position, e.role);
          const o = C.slot.outcomes.find((x) => x.id === reel.outcome);
          assert.equal(line.grade, o.label);
          if (e.role === 'out') {
            assert.equal(line.metric, '練習');
            assert.equal(line.value, o.label);
            assert.equal(line.text, '練習 ' + o.label + o.mark);
            assert.ok(!/\d/.test(line.text), '練習の行に試合の成績の数字が出ない: ' + line.text);
            stats.practiceLines++;
          } else {
            assert.notEqual(line.metric, '練習');
            if (reel.stat === 'velocity') {
              const before = V.velocityKmh(reel.before);
              const after = V.velocityKmh(reel.after);
              assert.equal(line.value, after + 'km/h');
              assert.equal(line.metric, after > before ? '最速更新' : '最速', label + ' 球速 ' + before + '→' + after + '（gain ' + reel.gain + '）');
              if (after > before) stats.velocityUp++;
              else if (reel.gain > 0) stats.velocityGainSame++;
              else stats.velocityNoGain++;
            }
            stats.otherLines++;
          }
          // M7 の呼び方（role を省いて config を渡す）は、立場なしと同じ
          assert.deepEqual(json(V.reelLine(reel, position, C)), json(V.reelLine(reel, position)));
          assert.deepEqual(json(V.reelLine(reel, position, null)), json(V.reelLine(reel, position)));
          assert.deepEqual(json(V.reelLine(reel, position, 'regular')), json(V.reelLine(reel, position)));
        }
      }
    }
    assert.equal(stageIdx, records.length - 1);

    // ---- 4. 注目度（行動を送る直前の state と最後の state）
    pre.forEach((p, k) => {
      const s = p.state;
      if (!s.career) return;
      const got = checkOutlook(s, stats, label + ' step ' + k);
      // draft 局面：次に起きる draft イベントの chance・year・age と同じ
      if (s.phase === 'draft') {
        const next = Dopa.engine.step(s, p.action);
        const d = next.events.find((e) => e.type === 'draft');
        assert.equal(got.chance, d.chance, label + ' scoutOutlook.chance は draft イベントの chance');
        assert.equal(got.year, d.year);
        assert.equal(got.age, d.age);
        assert.equal(got.draftKind, d.kind);
        stats.outlookDraftCross++;
        // 指名の確率の目安が 10% 未満（圏外）なら、指名される率は低い（確率として整合）
        assert.equal(d.drafted === true || d.drafted === false, true);
      }
      // ---- 5. 進学先
      if (s.phase === 'school') {
        const stage = s.pending.stage;
        const words = V.stageWords(stage);
        assert.ok(words.choose && words.place && words.join);
        for (const o of s.pending.offers) {
          stats.offers++;
          assert.equal(o.school.label, V.schoolTypeLabel(o.school.type, stage), '学校の種類の呼び名');
          const club = /クラブ$/.test(o.school.name);
          const work = stage === 'workHigh' || stage === 'workUniv';
          if (work) stats.workOffers++;
          if (o.school.type === 'poor' && work) {
            assert.ok(club && o.school.name.length > 3, '貧乏の社会人は「〇〇クラブ」: ' + o.school.name);
            stats.clubs++;
          } else assert.ok(!club, '貧乏の社会人以外に「クラブ」が付いた: ' + o.school.type + ' ' + stage + ' ' + o.school.name);
          const rc = o.roleChances;
          const warn = V.roleWarning(rc);
          assert.equal(warn, rc.regular < WARN_BELOW && rc.bench < WARN_BELOW, 'roleWarning（' + JSON.stringify(rc) + '）');
          if (o.school.type === 'rising' || o.school.type === 'poor') assert.equal(warn, false, '確定の学校に確認は出ない');
          if (warn) stats.warn++;
          else stats.nonWarn++;
        }
      }
    });
    checkOutlook(r.state, stats, label + ' 最後');
    // 学校の名前（進んだ先）にも同じ規則
    for (const rec of records) {
      assert.equal(rec.school.label, V.schoolTypeLabel(rec.school.type, rec.stage), rec.stage + ' の学校の呼び名');
    }
  }
  assert.equal(stats.runs, N);
  if (N >= 600) {
    for (const k of ['regular', 'bench', 'out']) assert.ok(stats.roles[k] > 0, k);
    assert.ok(stats.prevRole.first > 0 && stats.prevRole.same > 0 && stats.prevRole.changed > 0, JSON.stringify(stats.prevRole));
    for (const k of ['sure', 'strong', 'watch', 'none']) assert.ok(stats.outlook[k] > 0, '注目度 ' + k + ' が通っていない: ' + JSON.stringify(stats.outlook));
    for (const s of ['high', 'university', 'workHigh', 'workUniv']) assert.ok(stats.outlookStage[s] > 0, s);
    assert.ok(stats.univReached[0] > 0 && stats.univReached[1] > 0, '大学進学の目安の届いた・届かない: ' + stats.univReached);
    assert.ok(stats.outlookDraftCross > 0 && stats.outlookNull > 0);
    for (const k of ['jackpot', 'good', 'normal', 'bust']) assert.ok(stats.poorLabels[k] > 0, '貧乏校の ' + k); // bigBust は5%程度で件数が少ないので必須にしない（別のテストで作った spin で確かめる）
    assert.ok(stats.plateau > 0 && stats.withMates > 0 && stats.zoneRows > 0, JSON.stringify(stats));
    assert.ok(stats.practiceLines > 0 && stats.otherLines > 0);
    assert.ok(stats.velocityUp > 0 && stats.velocityNoGain > 0, '球速：' + JSON.stringify(stats));
    assert.ok(stats.velocityGainSame > 0, '球速が伸びたのに km/h が同じ例（U10 の不具合の形）が通っていない: ' + stats.velocityGainSame);
    assert.ok(stats.clubs > 0 && stats.warn > 0 && stats.nonWarn > 0, 'クラブ ' + stats.clubs + '・確認 ' + stats.warn + '/' + stats.nonWarn);
  }
  if (process.env.DOPA_FLOW_VERBOSE) process.stderr.write('  T-918 の検査 ' + JSON.stringify(stats) + '\n');
});

test('scoutOutlook：総合を動かすと、注目度の段が 圏外 → 注目 → 有力 → 当確 と上がる（境目は 0.1・0.5・0.95、高校の大学進学の目安は総合50）', () => {
  // 高校2年の年の初めの state（指名のドラフトはこの年の終わり）を、各モードで作る
  for (const mode of MODES) {
    let st = null;
    playThrough(Dopa, {
      seed: 777, mode, kind: 'batter', policy: 'smart',
      beforeStep: (s) => { if (!st && s.phase === 'spin' && s.career.stage === 'high' && s.career.year === 1) st = json(s); },
    });
    assert.ok(st, mode + ' の高校の state');
    let prev = null;
    const seen = new Set();
    let reachedFlip = null;
    for (let v = 0; v <= 100; v += 0.5) {
      const s = json(st);
      for (const k of Object.keys(s.player.stats)) s.player.stats[k] = v;
      const o = E.scoutOutlook(s);
      assert.equal(o.year, 3);
      assert.equal(o.age, 18);
      assert.equal(o.draftKind, 'high');
      near(o.chance, E.draftChance(E.scoutBreakdown(s).total, 'high', mode, 18), 1e-12);
      assert.equal(o.level, levelOf(o.chance).id, mode + ' 総合 ' + v + ' chance ' + o.chance);
      assert.equal(o.university.reached, V.overall(s.player.stats) >= 50);
      if (prev) {
        assert.ok(o.chance >= prev.chance - 1e-12, '総合が上がれば確率は下がらない');
        const rank = { none: 0, watch: 1, strong: 2, sure: 3 };
        assert.ok(rank[o.level] >= rank[prev.level], '段が下がらない');
        if (o.university.reached && !prev.university.reached) reachedFlip = v;
      }
      seen.add(o.level);
      prev = o;
    }
    assert.deepEqual([...seen].sort(), ['none', 'strong', 'sure', 'watch'], mode + ' で4段すべて通る');
    assert.ok(reachedFlip !== null && reachedFlip <= 50 && reachedFlip > 49, '総合50で大学進学の目安に届く: ' + reachedFlip);
  }
});

test('growthBreakdown：作った spin イベント（伸び悩み・貧乏校の3つの運・ゾーン・チームメイト・3モード・全段階）でも積が mult と一致する。古いイベント（multInfo なし）でも例外にならない', () => {
  const stages = Object.keys(C.timeline.stages);
  let n = 0;
  for (const stage of stages) {
    for (const mode of MODES) {
      for (const plateau of [0, -0.1]) {
        for (const luck of [null, 'jackpot', 'good', 'normal', 'bust', 'bigBust']) {
          if (luck && stage === 'elementary') continue; // 小学は少年野球チーム（kids）だけ
          for (const tb of [0, 0.09, 0.15]) {
            for (const zone of [false, true]) {
              for (const role of ['regular', 'bench', 'out']) {
                const base = C.growthTypes.late.mult[C.timeline.growthPeriodOfStage[stage]];
                const school = luck ? C.schools.poorLuck.find((x) => x.id === luck).growthMult : { regular: 1.1, bench: 1.0, out: 0.8 }[role];
                const parts = { growthType: base + plateau, school, teammates: 1 + tb, mode: C.modes[mode].growthMult };
                const e = {
                  type: 'spin', reels: [], injured: false, zone, mult: parts.growthType * parts.school * parts.teammates * parts.mode,
                  multParts: parts, stage, year: 1, grade: V.gradeLabel(stage, 1), role,
                  multInfo: { schoolType: luck ? 'poor' : stage === 'elementary' ? 'kids' : 'public', role, poorLuck: luck, growthType: 'late', growthTypeBase: base, plateau, teammateBonus: tb, mode, zone },
                };
                const bd = V.growthBreakdown(e);
                near(bd.rows.filter((r) => typeof r.mult === 'number').reduce((a, r) => a * r.mult, 1), e.mult, 1e-9);
                assert.equal(bd.rows.some((r) => r.id === 'zone'), zone);
                // 古いイベント（M8 までの形：multInfo・stage なし）
                const old = json(e);
                delete old.multInfo; delete old.stage; delete old.year; delete old.grade; delete old.role;
                const bo = V.growthBreakdown(old);
                near(bo.rows.filter((r) => typeof r.mult === 'number').reduce((a, r) => a * r.mult, 1), e.mult, 1e-9, '古い形');
                assert.deepEqual(json(bo.rows.map((r) => r.id)), ['school', 'growthType', 'mode', 'teammates'].concat(zone ? ['zone'] : []));
                n++;
              }
            }
          }
        }
      }
    }
  }
  assert.ok(n > 2000, String(n));
});

test('abilityDescription：全特殊能力に説明があり、数は config の値と合う。知らない id は空文字。gainNote・gradeShortLabel・stageWords', () => {
  const stats = [...C.player.stats.batter, ...C.player.stats.pitcher];
  const ids = [];
  for (const s of new Set(stats)) ids.push('talent:' + s);
  for (const k of Object.keys(C.abilities.rare)) ids.push(k);
  for (const k of Object.keys(C.abilities.minus)) ids.push(k);
  assert.equal(ids.length, new Set(stats).size + 6 + 4, '才の数 + レア6 + マイナス4');
  for (const id of ids) {
    const d = V.abilityDescription(id);
    assert.ok(typeof d === 'string' && d.length > 0 && d.length <= 40, id + ' の説明: ' + d);
    assert.ok(!/[{}]|undefined|NaN/.test(d), id + ' に差し込みの残り: ' + d);
  }
  // 数は企画書の表と同じ（config を読まずに書き写した）
  const has = (id, ...words) => { const d = V.abilityDescription(id); for (const w of words) assert.ok(d.includes(w), id + ' の説明に「' + w + '」: ' + d); };
  has('practiceDemon', '半分');
  has('bigStage', '1.3倍');
  has('scoutFavorite', '+2');
  has('zoneBody', '2倍');
  has('limitless', '80', '半分');
  has('reliableSenior', '+2%');
  has('injuryProne', '5%');
  has('chokes', '25%', '1段');
  has('streaky', '1.5倍', '1.3倍');
  has('plateau', '大学', '社会人', '−0.1');
  for (const s of new Set(stats)) has('talent:' + s, C.player.statLabels[s], '1.3倍');
  for (const bad of ['', 'nope', '__proto__', 'constructor', 'toString', 'talent:nope', 'talent:', null, undefined]) {
    assert.equal(V.abilityDescription(bad), '', String(bad));
  }
  // 半減・上限
  assert.ok(V.gainNote('halved', 'normal').includes('80'));
  assert.equal(V.gainNote('halved', 'normal'), V.gainNote('halved', 'easy'));
  for (const [mode, cap] of [['normal', 100], ['easy', 100], ['veryEasy', 100]]) assert.ok(V.gainNote('capped', mode).includes(String(cap)), mode);
  assert.equal(V.gainNote('nope', 'normal'), '');
  assert.throws(() => V.gainNote('capped', 'nope'));
  // 学年の短い呼び名・段階のことば
  for (let y = 1; y <= 5; y++) {
    assert.equal(V.gradeShortLabel('workHigh', y), '社' + y);
    assert.equal(V.gradeShortLabel('workUniv', y), '社' + y);
    assert.equal(V.gradeLabel('workHigh', y), '社会人' + y + '年目');
  }
  for (const [stage, last] of [['elementary', 6], ['junior', 3], ['high', 3], ['university', 4]]) for (let y = 1; y <= last; y++) assert.equal(V.gradeShortLabel(stage, y), V.gradeLabel(stage, y));
  assert.throws(() => V.gradeShortLabel('nope', 1));
  const W = {
    elementary: ['入団', 'チームを選ぶ', 'チーム'],
    junior: ['入学', '進学先を選ぶ', '進学先'], high: ['入学', '進学先を選ぶ', '進学先'], university: ['入学', '進学先を選ぶ', '進学先'],
    workHigh: ['入社', '所属先を選ぶ', '所属先'], workUniv: ['入社', '所属先を選ぶ', '所属先'],
  };
  for (const [stage, [join, choose, place]] of Object.entries(W)) assert.deepEqual(json(V.stageWords(stage)), { join, choose, place }, stage);
  assert.throws(() => V.stageWords('nope'));
  assert.throws(() => V.stageWords('toString'));
  // 進学先の確認の境目
  assert.equal(V.roleWarning({ regular: 0.19, bench: 0.19, out: 0.62 }), true);
  assert.equal(V.roleWarning({ regular: 0.2, bench: 0.1, out: 0.7 }), false);
  assert.equal(V.roleWarning({ regular: 0.1, bench: 0.2, out: 0.7 }), false);
  assert.equal(V.roleWarning({ regular: 0, bench: 0, out: 1 }), true);
  assert.equal(V.roleWarning({ regular: 1, bench: 0, out: 0 }), false);
});

test('reelLine：ベンチ外の練習（全能力・全役）、球速の最速更新の境目', () => {
  const kmh = (v) => V.velocityKmh(v);
  // 球速：perPoint 0.5 なので、伸びが小さいと km/h が同じ
  const mk = (before, gain, role) => ({ stat: 'velocity', outcome: 'single', gain, before, after: before + gain });
  let found = false;
  for (let b = 40; b < 80; b += 0.1) {
    for (const g of [0.2, 0.5, 1, 1.5, 3]) {
      const r = mk(b, g);
      const line = V.reelLine(r, 'pitcher', 'regular');
      const up = kmh(b + g) > kmh(b);
      assert.equal(line.metric, up ? '最速更新' : '最速', 'before ' + b + ' gain ' + g);
      if (!up && g > 0) found = true;
    }
  }
  assert.ok(found, '伸びたのに km/h が同じ例');
  // before がない古いイベントは gain > 0
  assert.equal(V.reelLine({ stat: 'velocity', outcome: 'single', gain: 1, after: 50 }, 'pitcher').metric, '最速更新');
  assert.equal(V.reelLine({ stat: 'velocity', outcome: 'miss', gain: 0, after: 50 }, 'pitcher').metric, '最速');
  // ベンチ外：全能力・全役で「練習 ＜格＞」、試合の成績の語が入らない
  const metrics = [];
  for (const row of Object.values(C.slot.reelStats.byStat)) metrics.push(row.metric);
  for (const pos of Object.values(C.slot.reelStats.byPosition || {})) for (const row of Object.values(pos)) metrics.push(row.metric);
  for (const stat of new Set([...C.player.stats.batter, ...C.player.stats.pitcher])) {
    for (const o of C.slot.outcomes) {
      for (const position of Object.keys(C.player.positions)) {
        const line = V.reelLine({ stat, outcome: o.id, gain: 1, before: 40, after: 41 }, position, 'out');
        assert.equal(line.text, '練習 ' + o.label + o.mark, stat + ' ' + o.id + ' ' + position);
        for (const m of metrics) assert.ok(!line.text.includes(m), '練習の行に ' + m);
        const live = V.reelLine({ stat, outcome: o.id, gain: 1, before: 40, after: 41 }, position, 'bench');
        assert.notEqual(live.metric, '練習', 'ベンチ入りは試合の成績を出す');
      }
    }
  }
  // 例：特大 → 「練習 特大！」（企画書 U7）
  assert.equal(V.reelLine({ stat: 'power', outcome: 'triple', gain: 5, before: 40, after: 45 }, 'first', 'out').text, '練習 特大！');
});

// ---- T-914（M9 の最後の検証）：成長型を伏せたあと（T-921、D-084 (1)・(3)）----
// 期待する値は企画書・api.md から書き写したもの：成長型は中学卒業（段階 junior の終わり）で分かる（growthTypeRevealed イベント）ので、
// 小学・中学の年は伏せる、高校から先は分かっている。伏せる年も行の積は spin.mult と一致する（hidden は表示を「？」にする印で、行の内部の mult は残る）。
test('T-921 通しプレイ：成長型を伏せた年も growthBreakdown の行の積が spin.mult と一致し、hidden は成長型の行だけ・伏せた年だけ。multInfo.growthTypeRevealed は小学・中学 false、高校から true', () => {
  const REVEALED_FROM = { elementary: false, junior: false }; // 小学・中学（段階 id は junior）。それ以外の段階は true
  const stat = { runs: 0, spins: 0, hiddenYears: 0, shownYears: 0, hiddenByStage: {}, shownByStage: {}, roleChances: 0, guaranteedChances: 0, bySchool: {} };
  for (let i = 0; i < N; i++) {
    const combo = COMBOS[i % COMBOS.length];
    const seed = SEED0 + 7000 + i;
    const r = playThrough(Dopa, { seed, mode: combo.mode, kind: combo.kind, policy: combo.policy, teammates: [] });
    stat.runs++;
    const label = 'seed ' + seed + ' ' + combo.mode + '/' + combo.kind + '/' + combo.policy;
    let revealedEvent = false; // growthTypeRevealed イベントを受けたか（そのあとの年から分かっている）
    for (const log of r.log) {
      for (const e of log.events) {
        if (e.type === 'growthTypeRevealed') { revealedEvent = true; continue; }
        if (e.type === 'regularCheck') {
          const rc = e.roleChances;
          assert.ok(rc && typeof rc.regular === 'number' && typeof rc.bench === 'number' && typeof rc.out === 'number', label + ' regularCheck.roleChances がない');
          near(rc.regular + rc.bench + rc.out, 1, 1e-9, label + ' roleChances の和');
          assert.ok(rc.regular >= 0 && rc.bench >= 0 && rc.out >= 0 && rc.regular <= 1 && rc.bench <= 1 && rc.out <= 1, label + ' roleChances が 0〜1 に収まらない');
          if (e.guaranteed) {
            assert.deepEqual(json(rc), { regular: 1, bench: 0, out: 0 }, label + ' 確定の学校の roleChances');
            stat.guaranteedChances++;
          } else {
            near(rc.regular, e.chance, 1e-12, label + ' roleChances.regular は chance と同じ');
          }
          stat.roleChances++;
          continue;
        }
        if (e.type !== 'spin') continue;
        stat.spins++;
        const wantRevealed = !(e.stage in REVEALED_FROM);
        assert.equal(e.multInfo.growthTypeRevealed, wantRevealed, label + ' ' + e.stage + ' spin.multInfo.growthTypeRevealed');
        // growthTypeRevealed イベントのあとの年から true（イベントの前の年は false）
        assert.equal(e.multInfo.growthTypeRevealed, revealedEvent, label + ' ' + e.stage + ' growthTypeRevealed イベントとの前後');
        const bd = V.growthBreakdown(e);
        const numeric = bd.rows.filter((row) => typeof row.mult === 'number');
        near(numeric.reduce((a, row) => a * row.mult, 1), e.mult, 1e-9, label + ' ' + e.stage + ' 行の積 ≠ spin.mult');
        near(bd.mult, e.mult, 0, label + ' bd.mult');
        const hiddenRows = bd.rows.filter((row) => row.hidden);
        const g = bd.rows.find((row) => row.id === 'growthType');
        assert.ok(g, label + ' 成長型の行がある');
        if (wantRevealed) {
          assert.equal(hiddenRows.length, 0, label + ' ' + e.stage + ' 分かっている年に hidden の行がある');
          stat.shownYears++;
          stat.shownByStage[e.stage] = (stat.shownByStage[e.stage] || 0) + 1;
        } else {
          assert.deepEqual(json(hiddenRows.map((row) => row.id)), ['growthType'], label + ' ' + e.stage + ' 伏せる行は成長型だけ');
          // 内部の値は残る（数を伏せて「？」にするのは画面）
          assert.equal(typeof g.mult, 'number', label + ' 伏せた行の mult が数でない');
          assert.equal(g.mult, e.multParts.growthType, label + ' 伏せた行の mult は multParts.growthType');
          assert.equal(typeof g.text, 'string', label + ' 伏せた行の text');
          stat.hiddenYears++;
          stat.hiddenByStage[e.stage] = (stat.hiddenByStage[e.stage] || 0) + 1;
        }
        // 成長型以外の行は hidden でない（zone の行も）
        bd.rows.filter((row) => row.id !== 'growthType').forEach((row) => assert.equal(row.hidden, false, label + ' ' + row.id + ' が hidden'));
        // 画面（dev-ui）が使う形：hidden でない数の行と hidden の行を合わせて4つ（school・growthType・mode・teammates）。ゾーンの年だけ zone が足される
        assert.deepEqual(json(bd.rows.map((row) => row.id)), ['school', 'growthType', 'mode', 'teammates'].concat(e.zone || (e.multInfo && e.multInfo.zone) ? ['zone'] : []), label + ' 行の並び');
      }
    }
    assert.ok(revealedEvent, label + ' growthTypeRevealed イベントが出ていない');
  }
  assert.ok(stat.hiddenYears > 0 && stat.shownYears > 0, JSON.stringify(stat));
  assert.ok(stat.hiddenByStage.elementary > 0 && stat.hiddenByStage.junior > 0, '小学と中学の年を伏せた: ' + JSON.stringify(stat.hiddenByStage));
  assert.ok(stat.shownByStage.high > 0, '高校の年は伏せない');
  assert.ok(stat.roleChances > 0 && stat.guaranteedChances > 0, 'roleChances: ' + JSON.stringify(stat));
  assert.equal(Object.keys(stat.hiddenByStage).filter((k) => !(k in REVEALED_FROM)).length, 0, '高校以降に伏せた年がある');
  console.log('T-921 通しプレイ ' + stat.runs + '回：スピン ' + stat.spins + '（伏せた年 ' + stat.hiddenYears + ' ' + JSON.stringify(stat.hiddenByStage) + '、分かっている年 ' + stat.shownYears + '）、regularCheck ' + stat.roleChances + '（確定の学校 ' + stat.guaranteedChances + '）');
});

test('T-921 作った spin イベント：成長型を伏せた年（growthTypeRevealed: false）も、伏せない年も、全段階・3モード・ゾーン・貧乏校の運・チームメイトで行の積が mult と一致する。growthTypeRevealed のない古い形は伏せない', () => {
  let n = 0;
  for (const stage of Object.keys(C.timeline.stages)) {
    for (const mode of MODES) {
      for (const revealed of [false, true]) {
        for (const zone of [false, true]) {
          for (const tb of [0, 0.15]) {
            const base = C.growthTypes.early.mult[C.timeline.growthPeriodOfStage[stage]];
            const parts = { growthType: base, school: 1.1, teammates: 1 + tb, mode: C.modes[mode].growthMult };
            const e = {
              type: 'spin', reels: [], injured: false, zone, mult: parts.growthType * parts.school * parts.teammates * parts.mode, multParts: parts,
              stage, year: 1, grade: V.gradeLabel(stage, 1), role: 'regular',
              multInfo: { schoolType: stage === 'elementary' ? 'kids' : 'public', role: 'regular', poorLuck: null, growthType: 'early', growthTypeBase: base, growthTypeRevealed: revealed, plateau: 0, teammateBonus: tb, mode, zone },
            };
            const bd = V.growthBreakdown(e);
            near(bd.rows.filter((r) => typeof r.mult === 'number').reduce((a, r) => a * r.mult, 1), e.mult, 1e-9);
            assert.deepEqual(json(bd.rows.filter((r) => r.hidden).map((r) => r.id)), revealed ? [] : ['growthType']);
            // growthTypeRevealed のない形（T-918 の出力・M8 までの保存）は伏せない
            const noFlag = json(e); delete noFlag.multInfo.growthTypeRevealed;
            assert.equal(V.growthBreakdown(noFlag).rows.some((r) => r.hidden), false, 'growthTypeRevealed のない multInfo は伏せない');
            const old = json(e); delete old.multInfo;
            assert.equal(V.growthBreakdown(old).rows.some((r) => r.hidden), false, 'multInfo のない古いイベントは伏せない');
            n++;
          }
        }
      }
    }
  }
  assert.ok(n >= 40, String(n));
});
