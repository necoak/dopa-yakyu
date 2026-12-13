'use strict';
// T-1103（M11「ストレスを減らす」、D-107）：エンジンの部分。V4〜V7。
// どれも「見せ方」と「ことば」の変更で、伸びの量・確率・スカウト評価・乱数の並びは変えない
// （乱数の並びが同じことは tests/engine/m10.test.js と tests/engine/m9-t921.test.js の要約、
//   sim の値が同じことは node tools/sim.mjs で確かめる）。
//
// - V4：成績を能力ランクで1段ずらす（config.slot.reelStats.rankShift、view.reelLine）
// - V5：球速の表示を段階ごとの式に（config.player.velocity.byStage、view.velocityKmh）
// - V6：公式戦に出られない年は「練習」の表記（spin イベントの playsGames、reelLine の role 'none'）、
//       ベンチ入りの年は数を数える指標の数を半分（reelStats.countedStats・benchHalf）
// - V7：ことば（本塁補殺・ストライク率・大学の物差し・学校の名前・進学先の呼び名・退団／残留・ドラフト会議）
//
// 期待値は企画書（docs/game-design.md）から書き写すか、企画書の表を読んで照合する。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const V = Dopa.view;
const SIM = Dopa.sim;
const core = Dopa.core;
const DESIGN = fs.readFileSync(path.resolve(__dirname, '..', '..', 'docs', 'game-design.md'), 'utf8');
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);

const R = C.slot.reelStats;
const OUTCOMES = Array.from(C.slot.outcomes);
const OUTCOME_IDS = OUTCOMES.map((o) => o.id);
const STAGES = Object.keys(C.timeline.stages);
const COUNTING = ['power', 'speed', 'arm', 'defense', 'eye', 'stamina', 'breaking'];
const RATES = ['contact', 'control', 'stuff'];
const ALL_STATS = [...new Set([...C.player.stats.batter, ...C.player.stats.pitcher])];
const num = (v) => Number(/^(\d+)/.exec(v)[1]);

function reel(stat, outcome, over) {
  const o = OUTCOMES.find((x) => x.id === outcome);
  return Object.assign({ stat, outcome, roll: o.min, gain: o.min, before: 40, after: 40 + o.min, halved: false, capped: false }, over);
}

// heading（行の文字列）のあとの nth 番目の表を [[セル, …], …] で返す（区切りの行を除く。先頭が見出しの行）
function tableAfter(heading, nth) {
  const lines = DESIGN.split('\n');
  const at = lines.findIndex((l) => l.trim() === heading);
  assert.ok(at >= 0, '企画書に見出し「' + heading + '」がない');
  const tables = [];
  let cur = null;
  for (let i = at + 1; i < lines.length; i++) {
    const l = lines[i].trim();
    if (/^#{1,4} /.test(l)) break;
    if (l.startsWith('|')) {
      if (!cur) tables.push((cur = []));
      if (/^\|\s*-/.test(l)) continue;
      cur.push(l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
    } else cur = null;
  }
  const t = tables[nth || 0];
  assert.ok(t, '見出し「' + heading + '」のあとに ' + ((nth || 0) + 1) + ' 番目の表がない');
  return t;
}

// ===========================================================================
// config に足した値（docs/api.md 16節 M11）
// ===========================================================================

test('config（M11）：V4 のずらしの境目・V6 の数を数える指標とベンチ入りの半分', () => {
  // ランクの表の A の下限（70）と E の上限（39）
  deq(R.rankShift, { upFrom: 70, downTo: 39 });
  assert.equal(C.stats.ranks.find((r) => r.rank === 'A').min, R.rankShift.upFrom);
  assert.equal(C.stats.ranks.find((r) => r.rank === 'E').min, R.rankShift.downTo - 9);
  assert.equal(C.stats.ranks.find((r) => r.rank === 'D').min, R.rankShift.downTo + 1);
  deq(R.countedStats, COUNTING);
  assert.equal(R.benchHalf, true);
  // 数を数える指標は byStage の指標とそろう（率の指標と球速は入らない）
  for (const stage of Object.keys(R.byStage)) deq(Object.keys(R.byStage[stage]).slice().sort(), COUNTING.slice().sort(), stage);
  for (const stat of RATES.concat(['velocity'])) assert.ok(!R.countedStats.includes(stat), stat);
  // 既定の config を作り直しても同じ
  const fresh = Dopa.createConfig({});
  deq(fresh.slot.reelStats.rankShift, R.rankShift);
  deq(fresh.slot.reelStats.countedStats, R.countedStats);
  assert.equal(fresh.slot.reelStats.benchHalf, true);
});

test('企画書の表（M11、V5）：球速の表示の式が config.player.velocity.byStage と1対1', () => {
  const t = tableAfter('### 能力項目', 1);
  deq(t[0], ['段階', '表示の式', '上限']);
  const byLabel = { 小学: ['elementary'], 中学: ['junior'], '高校・大学・社会人': ['high', 'university', 'workHigh', 'workUniv'] };
  const B = C.player.velocity.byStage;
  const seen = [];
  for (const [label, formula, cap] of t.slice(1)) {
    const stages = byLabel[label];
    assert.ok(stages, '企画書の段階の名前が読めない: ' + label);
    const m = /^(\d+) \+ 数値 × ([\d.]+)$/.exec(formula);
    assert.ok(m, '式が読めない: ' + formula);
    const capM = /^(\d+)km\/h$/.exec(cap);
    assert.ok(capM, '上限が読めない: ' + cap);
    // M14（X5、D-151 (6)）：企画書の X5 の節「高校以上の表示の上限を 160km/h から 170km/h に上げる」が表より先に入った。
    // 表がまだ 160km/h のあいだは、X5 の文に書かれた値（170）と照合する（PO が表を直したら表の値のまま照合できる）
    let capV = Number(capM[1]);
    const x5 = /上限を (\d+)km\/h から (\d+)km\/h に上げる/.exec(DESIGN);
    if (label === '高校・大学・社会人' && x5 && capV === Number(x5[1])) capV = Number(x5[2]);
    for (const stage of stages) {
      seen.push(stage);
      deq(B[stage], { base: Number(m[1]), per: Number(m[2]), cap: capV }, stage);
    }
  }
  deq(seen.slice().sort(), STAGES.slice().sort(), '全段階がそろう');
  // 段階を渡さないときの既定（player.velocity.defaultStage）は高校の行（T-1110 で旧キー stats.velocityDisplay を消した）
  const def = C.player.velocity.defaultStage;
  assert.ok(Object.prototype.hasOwnProperty.call(B, def), '既定の段階が byStage にある: ' + def);
  deq(B[def], B.high, '既定と高校の式');
  // 旧キーは消えている（球速のことは player.velocity だけに置く）
  assert.equal(C.stats.velocityDisplay, undefined, 'stats.velocityDisplay は消した');
  // 高卒・大卒の社会人は同じ値（別のオブジェクト）
  deq(B.workHigh, B.workUniv);
  assert.notEqual(B.workHigh, B.workUniv);
});

test('企画書の表（M11、V7）：進学先の種類の呼び名が config.schools.names・types と1対1（「貧乏」→「無名」。D-111）', () => {
  const t = tableAfter('### 進学先の種類', 0);
  deq(t[0], ['種類', '中学', '高校', '大学', '社会人']);
  const period = { 中学: 'junior', 高校: 'high', 大学: 'university', 社会人: 'work' };
  const labelToType = {};
  for (const [type, row] of Object.entries(C.schools.types)) if (type !== 'kids') labelToType[row.label] = type;
  const seen = [];
  for (const row of t.slice(1)) {
    // 「普通（必ず出る）」「無名（本文では「貧乏校」と呼ぶ）」のような注は外す
    const label = row[0].replace(/（.*$/, '');
    const type = labelToType[label];
    assert.ok(type, '企画書の種類の名前が config.schools.types の label にない: ' + row[0]);
    seen.push(type);
    t[0].slice(1).forEach((head, i) => {
      assert.equal(C.schools.names[type][period[head]], row[i + 1], type + ' ' + head);
      const stage = head === '社会人' ? 'workHigh' : period[head];
      assert.equal(V.schoolTypeLabel(type, stage), row[i + 1], type + ' ' + stage);
    });
  }
  deq(seen.slice().sort(), Object.keys(C.schools.types).filter((x) => x !== 'kids').sort());
  assert.equal(C.schools.types.poor.label, '無名');
  // 内部の識別子と企画書の本文の呼び方はそのまま
  assert.ok(C.schools.types.poor, '識別子 poor は変えない');
  assert.ok(DESIGN.includes('内部の識別子 `poor` と、本書の本文の「貧乏校」という呼び方はそのままです'), '企画書の注が見つからない');
  for (const row of Object.values(C.schools.names)) for (const label of Object.values(row)) assert.ok(!label.includes('貧乏'), label);
});

test('企画書の文（M11、V7）：社会人の年の終わりの言い方（退団・残留・退団して引退。D-111）', () => {
  deq(C.draft.release.labels, { released: '退団', kept: '残留' });
  assert.equal(C.draft.endingLabels.released, '退団して引退');
  assert.equal(V.endingLabel({ reason: 'released' }), '退団して引退');
  assert.ok(DESIGN.includes('チームを離れることは**「退団」**、残ることは**「残留」**と出し、結果カードの終わり方は**「退団して引退」**と出す'), '企画書の言い方が見つからない');
  // 「戦力外通告」「契約更新」は config の文字に出てこない（内部の識別子 released は変えない）
  const text = JSON.stringify(json(C));
  for (const word of ['戦力外通告', '契約更新', '戦力外で引退']) assert.ok(!text.includes(word), word);
  assert.ok(C.draft.release.thresholds.workHigh.length > 0, '仕組み（戦力外）はそのまま');
});

test('企画書の文（M11、V7）：ドラフト会議の見出しは種類を付けない（config.draft.meetingLabel）', () => {
  assert.equal(C.draft.meetingLabel, 'ドラフト会議');
  assert.ok(!C.draft.meetingLabel.includes('高卒'), C.draft.meetingLabel);
  assert.ok(DESIGN.includes('「高卒ドラフト会議」→「ドラフト会議」'), '企画書の V7 の指摘が見つからない');
});

test('企画書の表（M11、V7）：大学の物差しが高校と同じか大きい（試合数の目安 65 ＞ 60）', () => {
  for (const stat of COUNTING) {
    const high = R.byStat[stat].values.map(num);
    const univ = R.byStage.university[stat].map(num);
    univ.forEach((v, i) => assert.ok(v >= high[i], '大学 ' + stat + ' ' + i + ' が高校より小さい: ' + v + ' < ' + high[i]));
  }
  // 奪三振だけは高校より多い（65試合）。ほかは高校と同じ表
  assert.ok(R.byStage.university.breaking.map(num).some((v, i) => v > R.byStat.breaking.values.map(num)[i]));
  assert.ok(DESIGN.includes('大学の成績が高校より小さい'), '企画書の V7 の指摘が見つからない');
});

// ===========================================================================
// V5：球速の表示（view.velocityKmh の stage）
// ===========================================================================

test('velocityKmh（V5）：段階ごとの式と上限。段階を省く・null・知らない段階は高校以降の式（M10 までと同じ）', () => {
  const B = C.player.velocity.byStage;
  for (const stage of STAGES) {
    const row = B[stage];
    for (let v = 0; v <= 100; v += 0.5) {
      assert.equal(V.velocityKmh(v, stage), Math.min(row.cap, Math.floor(row.base + v * row.per)), stage + ' ' + v);
    }
    assert.equal(V.velocityKmh(1000, stage), row.cap, stage + ' の上限');
  }
  // 企画書の例と api.md 10節の例
  assert.equal(V.velocityKmh(40), 130);
  assert.equal(V.velocityKmh(40, 'elementary'), 102);
  assert.equal(V.velocityKmh(40, 'junior'), 118);
  // 段階がないときは既定の式
  for (const stage of [undefined, null, 'nope', '', 'toString', '__proto__', 5, true]) {
    for (const v of [0, 17.5, 40, 99.9, 100]) assert.equal(V.velocityKmh(v, stage), V.velocityKmh(v, 'high'), String(stage) + ' ' + v);
  }
  // M10 までの呼び方 velocityKmh(v, config)
  const X = Dopa.createConfig({ player: { velocity: { byStage: { junior: { base: 100 } } } } });
  assert.equal(V.velocityKmh(40, X), 130);
  assert.equal(V.velocityKmh(40, 'junior', X), 128);
  assert.equal(V.velocityKmh(40, 'junior'), 118, 'config を渡しても既定は変わらない');
});

test('velocityKmh（V5）：どの数値でも、次の段階の表示が前の段階より下がらない（企画書の注）', () => {
  assert.ok(DESIGN.includes('どの数値でも、次の段階の表示が前の段階より下がることはない'), '企画書の注が見つからない');
  // 段階の並び（小学 → 中学 → 高校 → 大学 → 社会人）。高校以降は同じ式
  const order = ['elementary', 'junior', 'high', 'university', 'workHigh'];
  for (let v = 0; v <= 100; v += 0.1) {
    const kmh = order.map((s) => V.velocityKmh(v, s));
    for (let i = 1; i < kmh.length; i++) {
      assert.ok(kmh[i] >= kmh[i - 1], '数値 ' + v.toFixed(1) + ' で ' + order[i] + ' が ' + order[i - 1] + ' より下がる: ' + kmh.join('→'));
    }
  }
  // 大卒社会人（大学の次）も下がらない
  for (let v = 0; v <= 100; v += 0.5) assert.ok(V.velocityKmh(v, 'workUniv') >= V.velocityKmh(v, 'university'), String(v));
  // 段階が上がると、同じ数値でも表示は上がる（小6で95km/h前後、高3で140km/h台に届く形）
  assert.ok(V.velocityKmh(32, 'elementary') < V.velocityKmh(32, 'junior'));
  assert.ok(V.velocityKmh(32, 'junior') < V.velocityKmh(32, 'high'));
  assert.ok(V.velocityKmh(60, 'high') >= 140);
});

test('reelLine（V5）：球速の成績と「最速更新」は、その段階の式で決める', () => {
  for (const stage of STAGES) {
    for (const id of OUTCOME_IDS) {
      for (const over of [{ gain: 0, before: 56, after: 56 }, { gain: 0.4, before: 56, after: 56.4 }, { gain: 6, before: 50, after: 56 }]) {
        const r = reel('velocity', id, over);
        const line = V.reelLine(r, 'pitcher', 'regular', stage);
        assert.equal(line.value, V.velocityKmh(r.after, stage) + 'km/h', stage + ' ' + id);
        const up = V.velocityKmh(r.after, stage) > V.velocityKmh(r.before, stage);
        assert.equal(line.metric, up ? R.byStat.velocity.metric : R.byStat.velocity.metricNoGain, stage + ' ' + id + ' ' + JSON.stringify(over));
      }
    }
  }
  // 小学と中学では、同じ伸びでも「最速更新」になる境目が違う（0.4 の伸びは中学では km/h が変わらない年もある）
  const r = reel('velocity', 'grounder', { gain: 1, before: 40, after: 41 });
  assert.equal(V.reelLine(r, 'pitcher', 'regular', 'elementary').value, '102km/h');
  assert.equal(V.reelLine(r, 'pitcher', 'regular', 'junior').value, '118km/h');
  assert.equal(V.reelLine(r, 'pitcher', 'regular', 'high').value, '130km/h');
  assert.equal(V.reelLine(r, 'pitcher', 'regular').value, '130km/h');
});

// ===========================================================================
// V4：成績を能力ランクで1段ずらす
// ===========================================================================

// ずらした成績の期待値（表を引いてから、スピンの前の能力のランクで1段ずらす）
function wantValue(stat, position, stage, index, before) {
  const posRow = (R.byPosition[position] || {})[stat];
  const values = posRow ? posRow.values : (R.byStage[stage] && R.byStage[stage][stat]) || R.byStat[stat].values;
  let i = index;
  if (before >= R.rankShift.upFrom) i += 1;
  else if (before <= R.rankShift.downTo) i -= 1;
  return values[Math.max(0, Math.min(values.length - 1, i))];
}

test('reelLine（V4）：A 以上（70以上）は1段上、E 以下（39以下）は1段下、B〜D（40〜69）はその段のまま', () => {
  assert.ok(DESIGN.includes('スピンの前の能力が A 以上（70以上）なら表の1段上、E 以下（39以下）なら1段下の成績を引く。B〜D（40〜69）はその段のまま'), '企画書の V4 の決まりが見つからない');
  const positions = Object.keys(C.player.positions);
  for (const before of [0, 19, 29, 30, 39, 39.9, 40, 50, 69, 69.9, 70, 79, 80, 100]) {
    const dir = before >= 70 ? 1 : before <= 39 ? -1 : 0;
    for (const position of positions) {
      const kind = C.player.positions[position].kind;
      for (const stat of C.player.stats[kind]) {
        if (stat === 'velocity') continue;
        for (const stage of STAGES.concat([null])) {
          OUTCOME_IDS.forEach((id, i) => {
            const line = V.reelLine(reel(stat, id, { before, after: before + 1 }), position, 'regular', stage);
            const label = position + ' ' + stat + ' ' + id + ' ' + stage + ' before ' + before;
            assert.equal(line.value, wantValue(stat, position, stage, i, before), label);
            // 格と印は役のまま（ずらしの影響を受けない）
            assert.equal(line.grade, OUTCOMES[i].label, label);
            assert.equal(line.mark, OUTCOMES[i].mark, label);
            assert.equal(line.metric, V.reelLine(reel(stat, id), position, 'regular', stage).metric, label);
            // 表の両端は超えない
            const plain = V.reelLine(reel(stat, id, { before: 50, after: 51 }), position, 'regular', stage);
            if (dir > 0 && i === OUTCOME_IDS.length - 1) assert.equal(line.value, plain.value, 'ドパ級の1段上はドパ級: ' + label);
            if (dir < 0 && i === 0) assert.equal(line.value, plain.value, '伸びなしの1段下は伸びなし: ' + label);
          });
        }
      }
    }
  }
});

test('reelLine（V4）：ずらしは伸びの量と印に影響しない（同じ役なら gain・roll・grade・mark・outcome が同じ）', () => {
  assert.ok(DESIGN.includes('伸びの量（+4 など）と印（！・！！）は役のままで、ずらしの影響を受けない'), '企画書の V4 の注が見つからない');
  for (const stat of ALL_STATS) {
    // 球速の指標（最速更新／最速）は km/h が上がったかで変わるので、ここでは比べない（ずらしはかからない）
    if (stat === 'velocity') continue;
    const position = C.player.stats.batter.includes(stat) ? 'first' : 'pitcher';
    for (const id of OUTCOME_IDS) {
      const lines = [0, 39, 40, 69, 70, 100].map((before) => {
        const r = reel(stat, id, { before, after: before + 4, gain: 4, roll: 4 });
        const copy = json(r);
        const line = V.reelLine(r, position, 'regular', 'high');
        deq(r, copy, 'reelLine が入力の reel を変えた');
        return line;
      });
      for (const line of lines) {
        assert.equal(line.outcome, lines[0].outcome, stat + ' ' + id);
        assert.equal(line.grade, lines[0].grade, stat + ' ' + id);
        assert.equal(line.mark, lines[0].mark, stat + ' ' + id);
        assert.equal(line.metric, lines[0].metric, stat + ' ' + id);
        assert.equal(line.text, line.metric + ' ' + line.value + line.mark, stat + ' ' + id);
      }
    }
  }
  // 伸びの量は spin イベントの reel の値で、reelLine は読み替えない（通しプレイで確かめる）
  let spins = 0;
  for (let i = 0; i < 6; i++) {
    const opts = { seed: 7700 + i, mode: 'normal', policy: 'smart', position: i % 2 ? 'short' : 'pitcher' };
    let state = E.newGame({ seed: opts.seed, now: 0 }).state;
    for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
      const r = E.step(state, SIM.autoAction(state, opts));
      for (const ev of r.events) {
        if (ev.type !== 'spin') continue;
        for (const rl of ev.reels) {
          const o = OUTCOMES.find((x) => x.id === rl.outcome);
          const line = V.reelLine(rl, r.state.player.position, ev.playsGames ? ev.role : 'none', ev.stage);
          assert.equal(line.grade, o.label);
          assert.equal(line.mark, o.mark);
          assert.ok(ev.injured || (rl.roll >= o.min && rl.roll <= o.max), '伸びの量が役の幅の外');
          spins++;
        }
      }
      state = r.state;
    }
  }
  assert.ok(spins > 300, String(spins));
});

test('reelLine（V4）：球速と「練習」の年にはずらしをかけない。before がない古いイベントもずらさない', () => {
  for (const stage of STAGES.concat([null])) {
    for (const id of OUTCOME_IDS) {
      // 球速：before が高くても低くても、value は after の km/h そのまま
      for (const before of [10, 40, 90]) {
        const r = reel('velocity', id, { before, after: before + 2, gain: 2 });
        assert.equal(V.reelLine(r, 'pitcher', 'regular', stage).value, V.velocityKmh(r.after, stage) + 'km/h', stage + ' ' + id + ' ' + before);
      }
      // 「練習」の年（ベンチ外・公式戦に出られない年）：格の名前のまま
      for (const role of ['out', 'none']) {
        for (const before of [10, 40, 90]) {
          for (const stat of ALL_STATS) {
            const position = C.player.stats.batter.includes(stat) ? 'catcher' : 'pitcher';
            const line = V.reelLine(reel(stat, id, { before, after: before + 1 }), position, role, stage);
            assert.equal(line.metric, R.practiceMetric);
            assert.equal(line.value, line.grade);
          }
        }
      }
      // before がない古いイベント（M10 までの呼び方）
      for (const stat of COUNTING) {
        const old = { stat, outcome: id, gain: 1, after: 90 };
        const i = OUTCOME_IDS.indexOf(id);
        const table = stage && R.byStage[stage] ? R.byStage[stage][stat] : R.byStat[stat].values;
        assert.equal(V.reelLine(old, 'first', 'regular', stage).value, table[i], 'before なし ' + stat + ' ' + id + ' ' + stage);
      }
    }
  }
});

// ===========================================================================
// V6：公式戦に出られない年は「練習」、ベンチ入りの年は数を半分
// ===========================================================================

test('reelLine（V6）：role "none"（公式戦に出られない年）はベンチ外と同じ「練習 ＜格＞」', () => {
  for (const stage of STAGES.concat([null, undefined, 'nope'])) {
    for (const position of Object.keys(C.player.positions)) {
      const kind = C.player.positions[position].kind;
      for (const stat of C.player.stats[kind]) {
        for (const o of OUTCOMES) {
          const r = reel(stat, o.id);
          const line = V.reelLine(r, position, 'none', stage);
          deq(line, V.reelLine(r, position, 'out', stage), 'none とベンチ外が同じ: ' + stat + ' ' + o.id);
          assert.equal(line.text, R.practiceMetric + ' ' + o.label + o.mark);
          assert.ok(!/km\/h|本|割|個|回|%/.test(line.text), line.text);
        }
      }
    }
  }
  assert.equal(V.reelLine(reel('power', 'triple'), 'first', 'none').text, '練習 特大！');
  assert.ok(DESIGN.includes('公式戦に出られない年（急成長新設の1・2年目）も「練習」の表記**にし、役の格の名前で出す（例「練習 特大！」）'), '企画書の V6 の決まりが見つからない');
});

test('reelLine（V6）：ベンチ入りの年は数を数える指標の数が半分（切り捨て）。率の指標・球速・捕手の肩力はそのまま', () => {
  assert.ok(DESIGN.includes('ベンチ入りの年は、数を数える指標の数を半分（切り捨て）にする'), '企画書の V6 の決まりが見つからない');
  const half = (v) => String(Math.floor(num(v) / 2)) + v.replace(/^\d+/, '');
  for (const stage of STAGES.concat([null])) {
    for (const stat of COUNTING) {
      const position = C.player.stats.batter.includes(stat) ? 'first' : 'pitcher';
      OUTCOME_IDS.forEach((id, i) => {
        const r = reel(stat, id); // before 40（ずらしなし）
        const base = V.reelLine(r, position, 'regular', stage);
        const bench = V.reelLine(r, position, 'bench', stage);
        assert.equal(bench.value, half(base.value), stage + ' ' + stat + ' ' + id);
        assert.equal(bench.metric, base.metric);
        assert.equal(bench.grade, base.grade);
        assert.equal(bench.mark, base.mark);
        assert.ok(num(bench.value) * 2 <= num(base.value) && num(bench.value) * 2 >= num(base.value) - 1, '切り捨て');
      });
    }
    // 率の指標と球速、捕手の肩力（盗塁阻止率）は半分にしない
    for (const stat of RATES) {
      const position = C.player.stats.batter.includes(stat) ? 'first' : 'pitcher';
      for (const id of OUTCOME_IDS) deq(V.reelLine(reel(stat, id), position, 'bench', stage), V.reelLine(reel(stat, id), position, 'regular', stage), stage + ' ' + stat);
    }
    for (const id of OUTCOME_IDS) {
      const r = reel('velocity', id, { before: 50, after: 56, gain: 6 });
      deq(V.reelLine(r, 'pitcher', 'bench', stage), V.reelLine(r, 'pitcher', 'regular', stage), stage + ' velocity');
      const arm = reel('arm', id);
      deq(V.reelLine(arm, 'catcher', 'bench', stage), V.reelLine(arm, 'catcher', 'regular', stage), stage + ' catcher arm');
    }
  }
  // 企画書の例（高校のホームラン 大 7本 → 3本）と、ずらしと重なるとき（順は ずらし → 半分）
  assert.equal(V.reelLine(reel('power', 'double'), 'first', 'bench', 'high').value, '3本');
  assert.equal(V.reelLine(reel('power', 'double', { before: 80, after: 84 }), 'first', 'bench', 'high').value, '6本'); // 1段上の12本の半分
  assert.equal(V.reelLine(reel('power', 'double', { before: 20, after: 24 }), 'first', 'bench', 'high').value, '2本'); // 1段下の4本の半分
  // benchHalf を切れば半分にしない
  const X = Dopa.createConfig({ slot: { reelStats: { benchHalf: false } } });
  assert.equal(V.reelLine(reel('power', 'double'), 'first', 'bench', 'high', X).value, '7本');
});

test('playsGames（V6）：spin イベントに「その年、公式戦があるか」が入る（ベンチ外と急成長新設の1・2年目は false）', () => {
  const SC = core.school;
  // 急成長新設（3年目から）
  assert.equal(SC.tournamentFromYear('rising', 'high'), 3);
  for (const year of [1, 2]) assert.equal(SC.playsGames({ schoolType: 'rising', stage: 'high', year, role: 'regular' }), false, '新設 ' + year);
  assert.equal(SC.playsGames({ schoolType: 'rising', stage: 'high', year: 3, role: 'regular' }), true);
  // ベンチ外はどの学校でも false、ベンチ入りは true（控えとして出る）
  for (const type of ['public', 'elite', 'rising', 'poor']) {
    assert.equal(SC.playsGames({ schoolType: type, stage: 'high', year: 3, role: 'out' }), false, type);
    assert.equal(SC.playsGames({ schoolType: type, stage: 'high', year: 3, role: 'bench' }), true, type);
  }
  // 小学（大会は小6だけ）は「公式戦に出られない年」とは言わない（企画書 V6 が挙げるのは新設の出られない年とベンチ入りの年）
  for (let year = 1; year <= 6; year++) assert.equal(SC.playsGames({ schoolType: 'kids', stage: 'elementary', year, role: 'regular' }), true, '小' + year);
  // 大卒社会人の新設は2年目から（D-021 の切り詰め）
  assert.equal(SC.playsGames({ schoolType: 'rising', stage: 'workUniv', year: 1, role: 'regular' }), false);
  assert.equal(SC.playsGames({ schoolType: 'rising', stage: 'workUniv', year: 2, role: 'regular' }), true);
});

test('playsGames（V6）：通しプレイで、false の年は tournamentSkipped（notYet・notRegular）の年と一致する', () => {
  const counts = { plays: 0, spins: 0, no: 0, notYet: 0, out: 0 };
  for (let i = 0; i < 40; i++) {
    const opts = { seed: 5500 + i, mode: i % 3 === 0 ? 'easy' : 'normal', policy: i % 2 ? 'random' : 'smart', position: i % 2 ? 'short' : 'pitcher' };
    let state = E.newGame({ seed: opts.seed, now: 0 }).state;
    for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
      const r = E.step(state, SIM.autoAction(state, opts));
      const spin = r.events.find((e) => e.type === 'spin');
      if (spin) {
        counts.spins++;
        assert.equal(typeof spin.playsGames, 'boolean');
        const career = state.career;
        const skip = r.events.find((e) => e.type === 'tournamentSkipped');
        const held = C.timeline.stages[spin.stage].tournamentYears.includes(spin.year);
        if (spin.role === 'out') {
          assert.equal(spin.playsGames, false, 'ベンチ外');
          counts.out++;
        } else if (held && spin.year < core.school.tournamentFromYear(career.school.type, spin.stage)) {
          assert.equal(spin.playsGames, false, '新設の出られない年');
          assert.ok(skip && skip.reason === 'notYet');
          counts.notYet++;
        } else {
          assert.equal(spin.playsGames, true, '出られる年');
        }
        if (!spin.playsGames) {
          counts.no++;
          // その年のリールは「練習 ＜格＞」で出す
          for (const rl of spin.reels) {
            const line = V.reelLine(rl, r.state.player.position, 'none', spin.stage);
            assert.equal(line.metric, R.practiceMetric);
          }
        }
        // 大会に出られた年は必ず playsGames
        if (r.events.some((e) => e.type === 'tournament') || state.pending.type === 'playTournament') assert.equal(spin.playsGames, true);
      }
      state = r.state;
    }
    counts.plays++;
  }
  assert.ok(counts.spins > 400, String(counts.spins));
  assert.ok(counts.notYet > 0, '新設の出られない年の例がない');
  assert.ok(counts.out > 0, 'ベンチ外の年の例がない');
});

// ===========================================================================
// V7：学校の名前（公立・企業チーム）
// ===========================================================================

test('学校の名前（V7）：公立中学は「〇〇中学校」、公立高校は「〇〇高校」、国立大学は「〇〇大学」。学園・学院・中等部を使わない', () => {
  assert.ok(DESIGN.includes('公立中学は「〇〇中学校」、公立高校は「〇〇高校」、国立大学は「〇〇大学」で、「学園」「学院」「中等部」のような私立の付け方はしません'), '企画書の決まりが見つからない');
  const SC = core.school;
  deq(SC.suffixesOf('public', 'junior', C), ['中学校']);
  deq(SC.suffixesOf('public', 'high', C), ['高校']);
  deq(SC.suffixesOf('public', 'university', C), ['大学']);
  // 社会人の一般企業チームは時期の末尾（公立だけの差し替えはない）
  deq(SC.suffixesOf('public', 'work', C), C.schools.namePool.suffixes.work);
  const tails = { junior: '中学校', high: '高校', university: '大学' };
  let n = 0;
  for (let seed = 1; seed <= 120; seed++) {
    for (const stage of ['junior', 'high', 'university', 'workHigh', 'workUniv']) {
      const { offers } = SC.rollOffers({ stage, overall: 45 }, core.rng.create(seed), C);
      for (const o of offers) {
        const name = o.school.name;
        if (o.school.type === 'public' && tails[stage]) {
          assert.ok(name.endsWith(tails[stage]), stage + ' の公立の名前: ' + name);
          for (const bad of ['学園', '学院', '中等部']) assert.ok(!name.includes(bad), stage + ' の公立の名前に ' + bad + ': ' + name);
          n++;
        }
        // 企業チームに「倶楽部」は使わない（「〇〇クラブ」はクラブチーム＝無名の社会人だけ）
        assert.ok(!name.includes('倶楽部'), name);
        if (name.endsWith('クラブ')) assert.equal(o.school.type, 'poor', name);
      }
    }
  }
  assert.ok(n > 200, String(n));
  assert.ok(!C.schools.namePool.suffixes.work.includes('倶楽部'));
  for (const list of Object.values(C.schools.namePool.suffixes)) for (const s of list) assert.ok(!s.includes('倶楽部'), s);
});

test('学校の名前（V7）：末尾の材料を差し替えても、乱数を引く回数と並びは変わらない（M10 の材料と同じ rng）', () => {
  const { withM10Names } = require('./helpers/rng-digest.js');
  const old = withM10Names(C);
  for (let seed = 1; seed <= 60; seed++) {
    for (const stage of ['junior', 'high', 'university', 'workHigh']) {
      const a = core.school.rollOffers({ stage, overall: 45 }, core.rng.create(seed), C);
      const b = core.school.rollOffers({ stage, overall: 45 }, core.rng.create(seed), old);
      deq(a.rng, b.rng, '乱数の状態が違う: ' + stage + ' seed ' + seed);
      deq(a.offers.map((o) => o.school.type), b.offers.map((o) => o.school.type), '候補の種類');
      // prefix（材料を変えていない側）も同じ
      a.offers.forEach((o, i) => {
        const prefix = C.schools.namePool.prefixes.find((p) => o.school.name.startsWith(p));
        assert.ok(prefix, o.school.name);
        assert.ok(b.offers[i].school.name.startsWith(prefix), o.school.name + ' / ' + b.offers[i].school.name);
      });
    }
  }
  // 小学のチームの材料は変えていない
  deq(core.school.kidsSchool(core.rng.create(3), C).school, core.school.kidsSchool(core.rng.create(3), old).school);
});
