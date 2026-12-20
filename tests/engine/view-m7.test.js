'use strict';
// T-701（M7）：表示の補助の追加（src/engine/view.js、公開名 Dopa.view）と config の表の形。
// docs/api.md 10節（versionLabel・outcomeLabel・reelLine・tierLabel・tournamentFormat）、16節（meta、slot.outcomes の
// label・mark、slot.reelStats、tournament.names の format・title、tournament.tierLabels・noTierLabel）。
// 決定：D-061（バージョン）、D-062（役の格とリールの「今年の成績」）、D-063（大学・社会人のリーグ戦）、
// D-065（小学・中学の「地区大会」、球速の「最速更新」は gain > 0 のとき、打球の名前を表示に出さない）
// 企画書の表との突き合わせは design-values.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const V = Dopa.view;

const OUTCOME_IDS = ['miss', 'grounder', 'single', 'double', 'triple', 'homeRun', 'grandSlam'];
const STAGES = ['elementary', 'junior', 'high', 'university', 'workHigh', 'workUniv'];
const ALL_STATS = [...C.player.stats.batter, ...C.player.stats.pitcher];
const BATTED_BALL_NAMES = ['空振り', 'ゴロ', 'ヒット', '二塁打', '三塁打', '本塁打', '満塁弾'];

// ---------------------------------------------------------------------------
// config の表の形
// ---------------------------------------------------------------------------

test('config.meta（D-061・D-198）：version は文字列 0.2（形は 0.2 か 0.2.1）、versionPrefix は「ver 」', () => {
  assert.equal(C.meta.version, '0.2');
  assert.equal(typeof C.meta.version, 'string');
  assert.match(C.meta.version, /^\d+\.\d+(\.\d+)?$/);
  assert.equal(C.meta.versionPrefix, 'ver ');
  assert.ok(Object.isFrozen(C.meta));
});

test('config.slot.outcomes（D-062）：id・伸び・確率は変えず、label は格、mark は大・特大で「！」、超特大・ドパ級で「！！」', () => {
  const o = C.slot.outcomes;
  assert.deepEqual(Array.from(o, (x) => x.id), OUTCOME_IDS);
  assert.deepEqual(Array.from(o, (x) => x.label), ['伸びなし', '小', '中', '大', '特大', '超特大', 'ドパ級']);
  assert.deepEqual(Array.from(o, (x) => x.mark), ['', '', '', '！', '！', '！！', '！！']);
  // 変えていないこと（M6 までと同じ値）
  assert.deepEqual(Array.from(o, (x) => [x.min, x.max]), [[0, 0], [1, 1], [2, 3], [4, 5], [6, 8], [10, 12], [15, 20]]);
  assert.deepEqual(Array.from(o, (x) => x.prob), [0.12, 0.38, 0.30, 0.13, 0.05, 0.018, 0.002]);
  // 役の名前に打球の名前を使わない
  for (const x of o) for (const b of BATTED_BALL_NAMES) assert.ok(!x.label.includes(b), x.label);
});

test('config.slot.reelStats（D-062）：全能力に表があり、values は役の数と同じ長さ（球速だけ null）。捕手の肩力の差し替えがある', () => {
  const R = C.slot.reelStats;
  const n = C.slot.outcomes.length;
  assert.deepEqual(Object.keys(R.byStat).sort(), ALL_STATS.slice().sort());
  for (const stat of ALL_STATS) {
    const e = R.byStat[stat];
    assert.equal(typeof e.metric, 'string', stat);
    assert.ok(e.metric.length > 0, stat);
    // 球速（km/h で見せる能力。T-1110 で旧キー stats.velocityDisplay を消し、player.velocity.stat にした）
    if (stat === C.player.velocity.stat) {
      assert.equal(e.values, null);
      assert.equal(e.metric, '最速更新');
      assert.equal(e.metricNoGain, '最速');
      continue;
    }
    assert.equal(e.values.length, n, stat + ' の values の長さ');
    for (const v of e.values) assert.ok(typeof v === 'string' && v.length > 0, stat);
    // 同じ能力の中で成績はすべて違う（役が上がるほど変わる）
    assert.equal(new Set(e.values).size, n, stat);
  }
  const ca = R.byPosition.catcher.arm;
  assert.equal(ca.metric, '盗塁阻止率');
  assert.equal(ca.values.length, n);
  assert.equal(R.byStat.arm.metric, '本塁補殺'); // M11（T-1103、V7）
  // 差し替えは守備位置の名前と能力の名前だけ
  for (const [pos, rows] of Object.entries(R.byPosition)) {
    assert.ok(C.player.positions[pos], pos);
    for (const stat of Object.keys(rows)) assert.ok(ALL_STATS.includes(stat), pos + ' ' + stat);
  }
});

test('config.tournament.names（D-063）：全段階に format・title・local・national。大学・社会人は league、ほかは cup', () => {
  const N = C.tournament.names;
  assert.deepEqual(Object.keys(N).sort(), STAGES.slice().sort());
  for (const stage of STAGES) {
    const n = N[stage];
    assert.deepEqual(Object.keys(n).sort(), ['format', 'local', 'national', 'title']);
    assert.equal(n.format, ['university', 'workHigh', 'workUniv'].includes(stage) ? 'league' : 'cup', stage);
    for (const k of ['title', 'local', 'national']) assert.ok(typeof n[k] === 'string' && n[k].length > 0, stage + ' ' + k);
  }
});

test('config.tournament.tierLabels（D-063・D-065）：全段階にあり、段の数と同じ長さ。noTierLabel は「出場なし」', () => {
  const T = C.tournament;
  assert.deepEqual(Object.keys(T.tierLabels).sort(), STAGES.slice().sort());
  for (const stage of STAGES) {
    const labels = T.tierLabels[stage];
    assert.equal(labels.length, T.tiers.length, stage);
    assert.equal(new Set(labels).size, labels.length, stage + '：名前が重ならない');
  }
  // tiers[i].label（段階がわからないときの既定）は高校の名前
  assert.deepEqual(Array.from(T.tiers, (t) => t.label), Array.from(T.tierLabels.high));
  // id・伸び・スカウト評価は変えない
  assert.deepEqual(Array.from(T.tiers, (t) => t.id), ['localOut', 'localTop8', 'localWin', 'nationalTop8', 'nationalWin']);
  assert.deepEqual(Array.from(T.tiers, (t) => t.growth), [0, 1, 2, 4, 7]);
  assert.deepEqual(Array.from(T.tiers, (t) => t.scout), [0, 1, 2, 3, 5]);
  assert.equal(T.noTierLabel, '出場なし');
  // リーグ戦の段に「全国」「地方」「地区」を出さない
  for (const stage of ['university', 'workHigh', 'workUniv']) {
    for (const l of T.tierLabels[stage]) for (const b of ['全国', '地方', '地区']) assert.ok(!l.includes(b), stage + ' ' + l);
  }
  // 小学・中学は「地区大会」、高校は「地方大会」（D-065 (1)）
  for (const stage of ['elementary', 'junior']) assert.ok(T.tierLabels[stage].slice(0, 3).every((l) => l.startsWith('地区大会')), stage);
  assert.ok(T.tierLabels.high.slice(0, 3).every((l) => l.startsWith('地方大会')));
});

// ---------------------------------------------------------------------------
// versionLabel・outcomeLabel
// ---------------------------------------------------------------------------

test('versionLabel（D-061・D-198）：「ver 0.2」。config を渡せば、その値で作る', () => {
  assert.equal(V.versionLabel(), 'ver 0.2');
  assert.equal(V.versionLabel(C), 'ver 0.2');
  const c2 = Dopa.createConfig({ meta: { version: '0.2.1' } });
  assert.equal(V.versionLabel(c2), 'ver 0.2.1');
});

test('outcomeLabel（D-062）：id から格の名前。知らない id はそのまま文字にする', () => {
  const want = { miss: '伸びなし', grounder: '小', single: '中', double: '大', triple: '特大', homeRun: '超特大', grandSlam: 'ドパ級' };
  for (const [id, label] of Object.entries(want)) assert.equal(V.outcomeLabel(id), label, id);
  assert.equal(V.outcomeLabel('nope'), 'nope');
  assert.equal(V.outcomeLabel(undefined), 'undefined');
});

// ---------------------------------------------------------------------------
// reelLine（全能力 × 全役）
// ---------------------------------------------------------------------------

// 企画書「スロットの役 ＞ リールの見せ方」の表（期待値はここに直書きし、config の値とは独立に確かめる）。
// M10（T-1001、PO の決定 P4）：数を数える指標は高校の物差し（段階を渡さない呼び方は byStat の値）
const TABLE = {
  contact: ['打率', ['1割8分', '2割4分', '2割7分', '3割', '3割4分', '3割8分', '4割']],
  power: ['ホームラン', ['0本', '1本', '4本', '7本', '12本', '20本', '30本']],
  speed: ['盗塁', ['0個', '2個', '5個', '9個', '13個', '20個', '27個']],
  // M11（T-1103、V7）：指標は「バックホーム刺殺」→「本塁補殺」
  arm: ['本塁補殺', ['0回', '1回', '2回', '3回', '5回', '7回', '10回']],
  catcherArm: ['盗塁阻止率', ['1割', '2割', '2割5分', '3割', '4割', '5割', '6割']],
  defense: ['ファインプレー', ['0回', '1回', '3回', '5回', '8回', '12回', '18回']],
  eye: ['四球', ['0個', '4個', '9個', '15個', '22個', '30個', '42個']],
  // M11（T-1103、V7）：ストライク率の上限を 70%
  control: ['ストライク率', ['48%', '52%', '56%', '60%', '63%', '66%', '70%']],
  stamina: ['完投', ['0回', '1回', '2回', '3回', '5回', '7回', '10回']],
  breaking: ['奪三振', ['5個', '15個', '30個', '50個', '70個', '100個', '140個']],
  stuff: ['被打率', ['3割5分', '3割', '2割5分', '2割', '1割7分', '1割4分', '1割']],
};
const MARKS = ['', '', '', '！', '！', '！！', '！！'];
const GRADES = ['伸びなし', '小', '中', '大', '特大', '超特大', 'ドパ級'];

function reel(stat, outcome, over) {
  const o = C.slot.outcomes.find((x) => x.id === outcome);
  return Object.assign({ stat, outcome, roll: o.min, gain: o.min, before: 40, after: 40 + o.min, halved: false, capped: false }, over);
}

test('reelLine（D-062）：野手・投手の全能力 × 全役で、企画書の表の指標・成績・印と text', () => {
  const positions = Object.keys(C.player.positions).filter((p) => p !== 'catcher');
  for (const position of positions) {
    const kind = C.player.positions[position].kind;
    for (const stat of C.player.stats[kind]) {
      if (stat === 'velocity') continue;
      const [metric, values] = TABLE[stat];
      OUTCOME_IDS.forEach((id, i) => {
        const line = V.reelLine(reel(stat, id), position);
        const label = position + ' ' + stat + ' ' + id;
        assert.deepEqual(Object.keys(line), ['stat', 'outcome', 'grade', 'metric', 'value', 'mark', 'text'], label);
        assert.equal(line.stat, stat, label);
        assert.equal(line.outcome, id, label);
        assert.equal(line.grade, GRADES[i], label);
        assert.equal(line.metric, metric, label);
        assert.equal(line.value, values[i], label);
        assert.equal(line.mark, MARKS[i], label);
        assert.equal(line.text, metric + ' ' + values[i] + MARKS[i], label);
      });
    }
  }
});

test('reelLine（D-062）：肩力は捕手だけ「盗塁阻止率」、捕手以外の野手と守備位置なしは「本塁補殺」（M11）。捕手のほかの能力は変わらない', () => {
  OUTCOME_IDS.forEach((id, i) => {
    const c = V.reelLine(reel('arm', id), 'catcher');
    assert.equal(c.metric, TABLE.catcherArm[0]);
    assert.equal(c.value, TABLE.catcherArm[1][i]);
    assert.equal(c.text, TABLE.catcherArm[0] + ' ' + TABLE.catcherArm[1][i] + MARKS[i]);
    for (const pos of ['first', 'second', 'third', 'short', 'outfield', undefined, null]) {
      const o = V.reelLine(reel('arm', id), pos);
      assert.equal(o.metric, TABLE.arm[0], String(pos));
      assert.equal(o.value, TABLE.arm[1][i], String(pos));
    }
    for (const stat of ['contact', 'power', 'speed', 'defense', 'eye']) {
      assert.equal(V.reelLine(reel(stat, id), 'catcher').text, V.reelLine(reel(stat, id), 'first').text, stat);
    }
  });
});

test('reelLine（D-062・D-065 (2)）：球速は伸びたあとの km/h。gain > 0 なら「最速更新」、gain 0 なら「最速」', () => {
  OUTCOME_IDS.forEach((id, i) => {
    // 伸びた
    const up = V.reelLine(reel('velocity', id, { gain: 3.3, before: 50, after: 56 }), 'pitcher');
    assert.equal(up.metric, '最速更新', id);
    assert.equal(up.value, '138km/h', id); // 110 + 56 × 0.5
    assert.equal(up.mark, MARKS[i], id);
    assert.equal(up.grade, GRADES[i], id);
    assert.equal(up.text, '最速更新 138km/h' + MARKS[i], id);
    // 伸びなかった（伸びなし、ケガ、上限で伸びが0）
    const flat = V.reelLine(reel('velocity', id, { gain: 0, before: 56, after: 56 }), 'pitcher');
    assert.equal(flat.metric, '最速', id);
    assert.equal(flat.value, '138km/h', id);
    assert.equal(flat.text, '最速 138km/h' + MARKS[i], id);
  });
  // 役が伸びなしなら（gain 0）「最速」
  assert.equal(V.reelLine(reel('velocity', 'miss'), 'pitcher').metric, '最速');
  // 小数の after は velocityKmh と同じく切り捨て、160 で頭打ち
  assert.equal(V.reelLine(reel('velocity', 'single', { gain: 2, after: 41.9 }), 'pitcher').value, '130km/h');
  assert.equal(V.reelLine(reel('velocity', 'grandSlam', { gain: 18, after: 100 }), 'pitcher').value, '160km/h');
  // 企画書の例「最速更新 138km/h！」（大で after 56）
  assert.equal(V.reelLine(reel('velocity', 'double', { gain: 4, after: 56 }), 'pitcher').text, '最速更新 138km/h！');
});

test('reelLine：api.md 10節の例（ミートの大 → 打率 3割！）。知らない役・能力はエラー。入力は変えない', () => {
  const r = reel('contact', 'double');
  const before = json(r);
  assert.deepEqual(json(V.reelLine(r, 'first')), {
    stat: 'contact', outcome: 'double', grade: '大', metric: '打率', value: '3割', mark: '！', text: '打率 3割！',
  });
  assert.deepEqual(json(r), before);
  assert.throws(() => V.reelLine(reel('contact', 'double', { outcome: 'nope' }), 'first'));
  assert.throws(() => V.reelLine(reel('contact', 'double', { stat: 'nope' }), 'first'));
});

test('reelLine：表示の文字に打球の名前が出ない（全能力 × 全役 × 全守備位置）', () => {
  for (const position of Object.keys(C.player.positions)) {
    const kind = C.player.positions[position].kind;
    for (const stat of C.player.stats[kind]) {
      for (const id of OUTCOME_IDS) {
        for (const gain of [0, 2]) {
          const l = V.reelLine(reel(stat, id, { gain }), position);
          for (const s of [l.grade, l.metric, l.value, l.text]) {
            for (const b of BATTED_BALL_NAMES) assert.ok(!s.includes(b), position + ' ' + stat + ' ' + id + ': ' + s);
          }
        }
      }
    }
  }
});

test('reelLine：通しプレイの spin イベントの全リールで読める（ケガの年の球速は「最速」）', () => {
  let reels = 0;
  let injuredSeen = false;
  for (let seed = 1; seed <= 40; seed++) {
    const mode = ['normal', 'easy', 'veryEasy'][seed % 3];
    let { state } = Dopa.engine.newGame({ seed });
    let position = null;
    for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
      const action = Dopa.sim.autoAction(state, { mode, position: seed % 2 ? 'pitcher' : 'catcher' });
      const r = Dopa.engine.step(state, action);
      state = r.state;
      if (state.player) position = state.player.position;
      for (const e of r.events) {
        if (e.type !== 'spin') continue;
        if (e.injured) injuredSeen = true;
        for (const rl of e.reels) {
          const l = V.reelLine(rl, position);
          reels++;
          assert.equal(l.grade, V.outcomeLabel(rl.outcome));
          assert.ok(l.value.length > 0);
          if (rl.stat === 'velocity') {
            // M9 の追加（T-918、U10）：「最速更新」は km/h の表示が上がったときだけ
            assert.equal(l.metric, V.velocityKmh(rl.after) > V.velocityKmh(rl.before) ? '最速更新' : '最速');
            assert.equal(l.value, V.velocityKmh(rl.after) + 'km/h');
          }
          if (e.injured) assert.equal(rl.gain, 0);
        }
      }
    }
    assert.equal(state.phase, 'result', 'seed ' + seed);
  }
  assert.ok(reels > 1000, String(reels));
  // ケガの年が出なくても失敗にはしない（ケガがちは5%）。出たときは上で gain 0 を確かめている
  assert.equal(typeof injuredSeen, 'boolean');
});

// ---------------------------------------------------------------------------
// tierLabel・tournamentFormat
// ---------------------------------------------------------------------------

test('tierLabel（D-063・D-065）：段階ごとの段の名前（全段階 × 全段）', () => {
  const want = {
    elementary: ['地区大会で敗退', '地区大会ベスト8', '地区大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
    junior: ['地区大会で敗退', '地区大会ベスト8', '地区大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
    high: ['地方大会で敗退', '地方大会ベスト8', '地方大会優勝（全国出場）', '全国ベスト8', '全国優勝'],
    university: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '春秋連覇'],
    workHigh: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'],
    workUniv: ['リーグ4位以下', 'リーグ3位', 'リーグ2位', 'リーグ優勝', '前後期完全優勝'],
  };
  for (const [stage, labels] of Object.entries(want)) {
    labels.forEach((l, tier) => assert.equal(V.tierLabel(tier, stage), l, stage + ' ' + tier));
  }
  // api.md 10節の例
  assert.equal(V.tierLabel(4, 'university'), '春秋連覇');
  assert.equal(V.tierLabel(4, 'workHigh'), '前後期完全優勝');
  assert.equal(V.tierLabel(1, 'junior'), '地区大会ベスト8');
});

test('tierLabel：段階がないか知らなければ高校の名前（tiers[i].label）。段がない（null・undefined・負）なら「出場なし」', () => {
  for (let tier = 0; tier < C.tournament.tiers.length; tier++) {
    for (const stage of [undefined, null, 'nope', 'kids', 'toString', '__proto__']) {
      assert.equal(V.tierLabel(tier, stage), C.tournament.tiers[tier].label, String(stage) + ' ' + tier);
    }
  }
  for (const stage of [...STAGES, undefined]) {
    assert.equal(V.tierLabel(null, stage), '出場なし');
    assert.equal(V.tierLabel(undefined, stage), '出場なし');
    assert.equal(V.tierLabel(-1, stage), '出場なし');
  }
  // stageEnded の bestTier -1（一度も出ていない）
  assert.equal(V.tierLabel(-1, 'high'), C.tournament.noTierLabel);
});

test('tournamentFormat（D-063）：大学・社会人は league、小学・中学・高校は cup、知らない段階は cup', () => {
  const want = { elementary: 'cup', junior: 'cup', high: 'cup', university: 'league', workHigh: 'league', workUniv: 'league' };
  for (const [stage, f] of Object.entries(want)) assert.equal(V.tournamentFormat(stage), f, stage);
  for (const stage of ['nope', undefined, null, 'toString']) assert.equal(V.tournamentFormat(stage), 'cup', String(stage));
});

test('Dopa.view に M7 の関数がつながっている（public.js）', () => {
  for (const name of ['versionLabel', 'outcomeLabel', 'reelLine', 'tierLabel', 'tournamentFormat']) {
    assert.equal(typeof V[name], 'function', name);
    assert.equal(V[name], Dopa.core.view[name], name);
  }
});

// ---------------------------------------------------------------------------
// pending と tournament イベントの format・title（通しプレイ）
// ---------------------------------------------------------------------------

test('通しプレイ（D-063・D-065）：tournament の pending とイベントに format・title。大学・社会人は league と前半・後半のリーグ名', () => {
  const seenFormats = {};
  for (let seed = 1; seed <= 60; seed++) {
    const mode = ['normal', 'easy', 'veryEasy'][seed % 3];
    let { state } = Dopa.engine.newGame({ seed });
    let pending = null;
    for (let k = 0; k < 500 && state.phase !== 'result'; k++) {
      if (state.phase === 'tournament') {
        const p = state.pending;
        const n = C.tournament.names[p.stage];
        // M9（D-075）：pending に立場（role）が増えた
        assert.deepEqual(Object.keys(p), ['type', 'stage', 'year', 'format', 'title', 'localName', 'nationalName', 'role']);
        assert.ok(['regular', 'bench'].includes(p.role), p.role);
        assert.equal(p.format, n.format);
        assert.equal(p.title, n.title);
        assert.equal(p.localName, n.local);
        assert.equal(p.nationalName, n.national);
        pending = p;
      }
      const r = Dopa.engine.step(state, Dopa.sim.autoAction(state, { mode }));
      for (const e of r.events) {
        if (e.type !== 'tournament') continue;
        assert.ok(pending && pending.stage === e.stage && pending.year === e.year);
        for (const key of ['format', 'title', 'localName', 'nationalName']) assert.equal(e[key], pending[key], key);
        assert.equal(e.format, V.tournamentFormat(e.stage));
        seenFormats[e.stage] = e.format;
        assert.ok(typeof V.tierLabel(e.tier, e.stage) === 'string');
      }
      state = r.state;
    }
  }
  assert.equal(seenFormats.high, 'cup');
  assert.equal(seenFormats.elementary, 'cup');
  assert.equal(seenFormats.university, 'league');
});
