'use strict';
// T-308：調整の対象でない企画書の数値を固定する。
// 企画書（docs/game-design.md）の値をこのファイルに書き、src/engine/config.js の値と照合する。
// config の値を変えるとこのテストが落ちる（規則ごとのテストは config の値を読んで期待値にしているので、
// config を書き換えても通ってしまう。T-110 の QA の指摘）。
//
// ここに載せるのは M5 のバランス調整（T-501）で動かさない数値だけ。調整で動かす数値（ゾーンに入る確率、
// モードの倍率、学校の表、ドラフトのラインなど）は固定しない。
// 企画書の文言が変わったときに気づけるよう、根拠の文言が企画書にあることも確かめる。
// 探す文言は、値を含む最小限の部分にする（企画書の言い回しの小さな変更では落ちず、値が変われば落ちる。T-311）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine } = require('./helpers/load-engine.js');

const Dopa = loadEngine();
const C = Dopa.config;
const DESIGN = fs.readFileSync(path.resolve(__dirname, '..', '..', 'docs', 'game-design.md'), 'utf8');

const get = (obj, dotted) => dotted.split('.').reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), obj);

// [config のパス, 企画書の値, 企画書の節, 企画書の文言（この文字列が企画書にある）]
const FIXED = [
  ['zone.continueProb', 0.5, '基本ゲームループ ＞ ドパゾーン', '翌年も50%で続き'],
  // M7（D-062・D-064）：説明は打球の名前でなく役の格と伸びで言う
  ['abilities.talent.doubleOrBetterMult', 1.3, '特殊能力 ＞ 一覧（〇〇の才）', '大以上（+4以上）の確率が1.3倍'],
  ['abilities.rare.practiceDemon.missMult', 0.5, '特殊能力 ＞ 一覧（練習の鬼）', '| 練習の鬼 | 伸びなしの確率が半分'],
  ['abilities.minus.streaky.missMult', 1.5, '特殊能力 ＞ 一覧（波が大きい）', '| 波が大きい | 伸びなしの確率が1.5倍'],
  ['abilities.minus.streaky.homeRunOrBetterMult', 1.3, '特殊能力 ＞ 一覧（波が大きい）', '超特大以上の確率が1.3倍'],
  ['acquisition.homeRunTalentProb', 0.2, '特殊能力 ＞ 手に入れ方', '超特大以上が出たリールは、20%で'],
  // M7（D-061）：バージョン。M17（D-198）で 0.2
  ['meta.version', '0.2', '概要・コンセプト（バージョン。D-061・D-198）', '| バージョン | 0.2（'],
  ['abilities.minus.injuryProne.yearlyProb', 0.05, '特殊能力 ＞ 一覧（ケガがち）', '| ケガがち | 毎年5%で'],
  ['startingAbilities.talentProb', 0.3, '選手作成 ＞ 最初から持つ特殊能力', '30%で通常の特殊能力を1つ'],
  ['startingAbilities.minusProb', 0.1, '選手作成 ＞ 最初から持つ特殊能力', '10%でマイナス能力を1つ'],
  // T-502 で企画書に値が入った（「どちらになるかは50%ずつの抽選」）
  ['player.pitcherPowerStyleProb', 0.5, '選手作成 ＞ 初期能力（投手は速球派か技巧派）', '50%ずつの抽選'],
  // M6（T-601）：ユーザーの返事にもとづく決定の値（D-055・D-056・D-058）。入団時の伸びは仮の値（D-056、暫定）で、
  // 変えるのは PO（docs/dev-plan.md 5節の「調整で動かしてよい」値ではない）
  // M14（T-1401、X1・D-153）：D-058 の20人から100人に（PO が企画書を変えた）
  ['save.maxPlayers', 100, '実装方針とMVPスコープ ＞ 技術方針（X1・D-153）', '保存できる選手は100人まで'],
  // M14（T-1401、X3・D-150）：引き直しの回数（ユーザーの決定）。M16（T-1601、Q1・D-183）：何回でも（null＝上限なし）
  ['player.reroll.max', null, '選手作成 ＞ プレイヤーが決めるもの（M16 の Q1）', '初期値を何回でも引き直せる'],
  // M16（T-1601。企画書 Q1〜Q4 と共通の決まり、D-183〜D-189。PO の判断）
  ['player.reroll.guardAfterGeniusMs', 600, '画面構成・UI ＞ 改善の反映（M16）Q1（D-188 (5)）', '短い間（0.6秒ほど'],
  ['teammates.bonusCap', null, 'チームメイト ＞ 成長ボーナス（M16 の Q2）', '3人合計に上限はない（M16 の Q2'],
  ['teammates.bonusByRank.SS', 0.06, 'チームメイト ＞ 成長ボーナス（評価ランクの表。M16 の Q2）', '| SS | +6% |'],
  ['zone.guaranteeTripleOrBetter', true, '基本ゲームループ ＞ ドパゾーン（M16 の Q3）', '必ず1つ以上の能力が特大以上（+6以上）で大きく伸びます'],
  ['zone.tripleOrBetterMult', 2.5, '画面構成・UI ＞ 改善の反映（M16）Q3（D-188 (3)。動かさない）', 'ゾーン中の特大以上の倍率（2.5倍）は変えない'],
  ['abilities.maxCount', null, '特殊能力（M16 の Q4）', '持てる数に上限はありません（M16 の Q4'],
  ['sim.m14Goals.breakthrough.min', 0.005, '画面構成・UI ＞ 改善の反映（M16）共通の決まり（D-189）', 'M16 から **0.5〜4%** にする'],
  ['sim.m14Goals.breakthrough.max', 0.04, '画面構成・UI ＞ 改善の反映（M16）共通の決まり（D-189）', 'M16 から **0.5〜4%** にする'],
  ['draft.rankTiers.4.minMargin', -1, '進路とドラフト ＞ 指名ライン（指名順位の表。D-055）', '| −1以上 | 5位 |'],
  ['draft.rankTiers.5.rank', 6, '進路とドラフト ＞ 指名ライン（指名順位の表。D-055）', '| それ未満（−3未満を含む） | 6位 |'],
  ['draft.joinBonusByRank.0', 3, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 1位 | +3 |'],
  ['draft.joinBonusByRank.1', 2, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 2位・3位 | +2 |'],
  ['draft.joinBonusByRank.2', 2, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 2位・3位 | +2 |'],
  ['draft.joinBonusByRank.3', 1, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 4位〜6位 | +1 |'],
  ['draft.joinBonusByRank.5', 1, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 4位〜6位 | +1 |'],
  ['teammates.potentialAdjust.high', 8, 'バランス設計 ＞ 社会人ルートが有利になりすぎない仕掛け（伸びしろ補正）', '| 高卒（18歳） | +8 |'],
  // M8（D-068）：チームメイトのポジションの相性の倍率（PO の仮の値。変えるのは PO）
  ['teammates.positionMatch.same.mult', 1.5, 'チームメイト ＞ 成長ボーナス（相性の表。D-068）', '| 1.5倍 | +6% |'],
  ['teammates.positionMatch.otherField.mult', 0.75, 'チームメイト ＞ 成長ボーナス（相性の表。D-068）', '| 野手どうしで守備位置が違う | 0.75倍 |'],
  ['teammates.positionMatch.cross.mult', 0.5, 'チームメイト ＞ 成長ボーナス（相性の表。D-068）', '| 投手と野手 | 0.5倍 |'],
];

for (const [key, value, section, phrase] of FIXED) {
  test('企画書の数値の固定：' + key + ' = ' + value + '（' + section + '）', () => {
    assert.equal(get(C, key), value, 'config.' + key + ' が企画書の値と違う');
    assert.ok(DESIGN.includes(phrase), '企画書に「' + phrase + '」が見つからない（企画書が変わったら、このテストと config を見直す）');
  });
}

test('企画書の数値の固定：既定の config を作り直しても同じ値（createConfig の既定値）', () => {
  const fresh = Dopa.createConfig({});
  for (const [key, value] of FIXED) assert.equal(get(fresh, key), value, key);
});

// ---------------------------------------------------------------------------
// M7（T-701）：企画書の表と config の突き合わせ（D-061〜D-065）。
// 企画書の Markdown の表を読み、config の表（役の格、リールの「今年の成績」、大会名、段の名前）と1対1で比べる。
// 伸び・確率・スカウト評価は調整の対象（docs/dev-plan.md 5節）なので、ここでは名前と形だけを比べる（役の伸びの幅は比べる）
// ---------------------------------------------------------------------------

// config は別の realm（helpers/load-engine.js）で作られるので、配列は Array.from で写してから比べる

// heading（行の文字列）のあと、最初の表を [[セル, …], …] で返す（区切りの行を除く。先頭が見出しの行）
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

// '+0' → [0, 0]、'+2〜3' → [2, 3]
function range(cell) {
  const m = /^\+(\d+)(?:〜(\d+))?$/.exec(cell);
  assert.ok(m, '伸びの書き方が読めない: ' + cell);
  return [Number(m[1]), Number(m[2] === undefined ? m[1] : m[2])];
}

test('企画書の表（M7、D-062）：スロットの役の格の名前と伸びの幅が config.slot.outcomes と同じ', () => {
  const t = tableAfter('### スロットの役');
  assert.deepEqual(t[0].slice(0, 2), ['役', '能力の伸び']);
  const rows = t.slice(1);
  assert.equal(rows.length, C.slot.outcomes.length);
  rows.forEach((row, i) => {
    const o = C.slot.outcomes[i];
    assert.equal(o.label, row[0], '役 ' + o.id);
    assert.deepEqual([o.min, o.max], range(row[1]), '伸び ' + o.id);
    assert.equal(Dopa.view.outcomeLabel(o.id), row[0]);
  });
  assert.ok(DESIGN.includes('打球の名前（ゴロ、本塁打など）は使いません'), '企画書の役の名前の方針が見つからない');
});

test('企画書の文（M7、D-062）：大以上は「！」、超特大以上は「！！」（config.slot.outcomes の mark）', () => {
  assert.ok(DESIGN.includes('大以上は「！」、超特大以上は「！！」を付けます'), '企画書の「！」の決まりが見つからない');
  const labels = C.slot.outcomes.map((o) => o.label);
  const big = labels.indexOf('大');
  const huge = labels.indexOf('超特大');
  assert.ok(big > 0 && huge > big);
  C.slot.outcomes.forEach((o, i) => {
    assert.equal(o.mark, i >= huge ? '！！' : i >= big ? '！' : '', o.id);
  });
});

test('企画書の表（M7、D-062）：リールの見せ方の指標と成績が config.slot.reelStats と同じ（全能力 × 全役）', () => {
  const t = tableAfter('#### リールの見せ方（能力ごとの「今年の成績」）');
  const head = t[0];
  assert.deepEqual(head.slice(0, 2), ['能力', '指標']);
  assert.deepEqual(head.slice(2), Array.from(C.slot.outcomes, (o) => o.label), '表の列は役の格の並び');
  const R = C.slot.reelStats;
  const labelToStat = {};
  for (const [stat, label] of Object.entries(C.player.statLabels)) labelToStat[label] = stat;
  const seen = new Set();
  let catcher = false;
  for (const row of t.slice(1)) {
    const [name, metric, ...values] = row;
    assert.equal(values.length, C.slot.outcomes.length, name);
    let entry;
    if (name === '肩力（捕手）') {
      entry = R.byPosition.catcher.arm;
      catcher = true;
    } else {
      const stat = labelToStat[name.replace(/（捕手以外）$/, '')];
      assert.ok(stat, '企画書の能力の名前が config.player.statLabels にない: ' + name);
      seen.add(stat);
      entry = R.byStat[stat];
    }
    assert.ok(entry, name);
    if (name === '球速') {
      // 球速は伸びたあとの km/h（下の注）。指標は「最速更新」と「最速」
      assert.equal(entry.values, null);
      assert.ok(metric.startsWith(entry.metricNoGain), '球速の指標: ' + metric);
      for (const v of values) assert.equal(v, '○km/h');
      continue;
    }
    assert.equal(entry.metric, metric, name + ' の指標');
    assert.deepEqual(Array.from(entry.values), values, name + ' の成績');
  }
  assert.ok(catcher, '企画書に肩力（捕手）の行がない');
  assert.deepEqual([...seen].sort(), Object.keys(R.byStat).sort(), '企画書の表と config の能力が同じ');
  assert.deepEqual([...seen].sort(), [...C.player.stats.batter, ...C.player.stats.pitcher].sort(), '全能力がそろう');
  // 球速の注（D-065 (2)）
  const v = R.byStat.velocity;
  assert.ok(DESIGN.includes('伸びたときは指標を「' + v.metric + '」、伸びなしのときは「' + v.metricNoGain + '」にする'), '企画書の球速の注が見つからない');
  // 上の帯のタグの例（高校で「パワー ホームラン20本！！」。M10 で高校の物差しに）の指標・成績・印が reelLine と同じ。
  // 指標と成績のあいだの空白は企画書の例では無く、api.md 10節の text は空白あり（タグの組み立ては画面の側）
  const ex = Dopa.view.reelLine({ stat: 'power', outcome: 'homeRun', gain: 11, after: 50 }, 'first');
  assert.ok(DESIGN.includes('「' + C.player.statLabels.power + ' ' + ex.metric + ex.value + ex.mark + '」'), '企画書の上の帯の例: ' + ex.text);
  // 「最速更新 138km/h！」の例：大（！）で伸びたあと 56（110 + 56 × 0.5 = 138）
  const ex2 = Dopa.view.reelLine({ stat: 'velocity', outcome: 'double', gain: 4, after: 56 }, 'pitcher');
  assert.ok(DESIGN.includes('「' + ex2.text + '」'), '企画書の球速の例: ' + ex2.text);
});

// M10（T-1001、D-095、PO の決定 P4）：段階ごとの物差し。企画書「リールの見せ方」の2つめの表（小学・中学・大学・社会人）と
// config.slot.reelStats.byStage を1対1で比べ、高校（1つめの表の数を数える指標）は byStat と同じであることを確かめる。
// reelLine の stage で引いた値も表と同じ
test('企画書の表（M10、D-095）：段階ごとの物差しが config.slot.reelStats.byStage と同じ（全段階 × 数を数える指標 × 全役）', () => {
  assert.ok(DESIGN.includes('**段階ごとの物差し（数を数える指標。高校は上の表）**'), '企画書に段階ごとの物差しの見出しがない');
  const t = tableAfter('#### リールの見せ方（能力ごとの「今年の成績」）', 1);
  assert.deepEqual(t[0].slice(0, 2), ['段階', '能力']);
  assert.deepEqual(t[0].slice(2), Array.from(C.slot.outcomes, (o) => o.label), '表の列は役の格の並び');
  const R = C.slot.reelStats;
  const byLabel = { 小学: ['elementary'], 中学: ['junior'], 大学: ['university'], 社会人: ['workHigh', 'workUniv'] };
  const labelToStat = {};
  for (const [stat, label] of Object.entries(C.player.statLabels)) labelToStat[label] = stat;
  const seen = {};
  for (const [stageLabel, name, ...values] of t.slice(1)) {
    const stages = byLabel[stageLabel];
    assert.ok(stages, '企画書の段階の名前が読めない: ' + stageLabel);
    const stat = labelToStat[name.replace(/（捕手以外）$/, '')];
    assert.ok(stat, '企画書の能力の名前が config.player.statLabels にない: ' + name);
    assert.equal(values.length, C.slot.outcomes.length, stageLabel + ' ' + name);
    for (const stage of stages) {
      assert.ok(R.byStage[stage] && R.byStage[stage][stat], stage + ' ' + stat + ' の表が config にない');
      assert.deepEqual(Array.from(R.byStage[stage][stat]), values, stage + ' ' + stat);
      (seen[stage] = seen[stage] || []).push(stat);
      C.slot.outcomes.forEach((o, i) => {
        const line = Dopa.view.reelLine({ stat, outcome: o.id, gain: o.min, before: 40, after: 40 + o.min }, 'first', 'regular', stage);
        assert.equal(line.value, values[i], stage + ' ' + stat + ' ' + o.id);
        assert.equal(line.metric, R.byStat[stat].metric, stage + ' ' + stat + ' の指標は段階で変わらない');
      });
    }
  }
  // config の段階は高校を除く全段階。各段階の指標は企画書の表と同じ（数を数える7つ）
  const stagesOtherThanHigh = Object.keys(C.timeline.stages).filter((s) => s !== 'high');
  assert.deepEqual(Object.keys(R.byStage).sort(), stagesOtherThanHigh.sort());
  const counting = ['power', 'speed', 'arm', 'defense', 'eye', 'stamina', 'breaking'];
  for (const stage of stagesOtherThanHigh) {
    assert.deepEqual((seen[stage] || []).slice().sort(), counting.slice().sort(), stage + ' の行が企画書にそろう');
    assert.deepEqual(Object.keys(R.byStage[stage]).sort(), counting.slice().sort(), stage + ' の config の指標');
  }
  // 高校は1つめの表（byStat）。段階に 'high' を渡しても byStat と同じ
  for (const stat of counting) {
    C.slot.outcomes.forEach((o, i) => {
      const line = Dopa.view.reelLine({ stat, outcome: o.id, gain: o.min, before: 40, after: 40 + o.min }, 'first', 'regular', 'high');
      assert.equal(line.value, R.byStat[stat].values[i], 'high ' + stat + ' ' + o.id);
    });
  }
  // 試合数の目安と、率の指標・球速は段階で変えない注
  // M11（T-1103、V7）：大学の物差しを高校以上にしたので、試合数の目安も 50 → 65
  assert.ok(DESIGN.includes('小学30・中学40・高校60・大学65・社会人70試合'), '企画書の試合数の目安が見つからない');
  // M11（T-1103、V5）：球速は段階ごとに別の式になった（企画書「能力項目」の節）
  assert.ok(DESIGN.includes('率の指標（打率・盗塁阻止率・ストライク率・被打率）は段階で変えない'), '企画書の率の指標の注が見つからない');
  assert.ok(DESIGN.includes('球速は段階ごとに別の式を使う'), '企画書の球速の注が見つからない');
});

test('企画書の表（M7、D-063）：大会の形式と大会名が config.tournament.names と同じ', () => {
  const t = tableAfter('### 結果とボーナス', 0);
  assert.deepEqual(t[0], ['段階', '形式', '大会名']);
  const FORMAT = { トーナメント: 'cup', リーグ戦: 'league' };
  const byLabel = { 小学: ['elementary'], 中学: ['junior'], 高校: ['high'], 大学: ['university'], 社会人: ['workHigh', 'workUniv'] };
  const seen = [];
  for (const [label, format, name] of t.slice(1)) {
    const stages = byLabel[label];
    assert.ok(stages, '企画書の段階の名前が読めない: ' + label);
    for (const stage of stages) {
      seen.push(stage);
      const n = C.tournament.names[stage];
      assert.equal(n.format, FORMAT[format], stage + ' の形式');
      // 大会名のセルは「まとめの名前（地方大会 → 全国大会）」「まとめの名前（春・秋）」の形
      assert.ok(name.startsWith(n.title + '（'), stage + ' の大会名: ' + name + ' / ' + n.title);
      if (n.format === 'league') {
        const [a, b] = name.slice(n.title.length + 1).split('。')[0].replace(/）$/, '').split('・');
        assert.equal(n.local, n.title + ' ' + a, stage + ' の前半');
        assert.equal(n.national, n.title + ' ' + b, stage + ' の後半');
      } else {
        const [a, b] = name.slice(n.title.length + 1).replace(/）$/, '').split(' → ');
        assert.equal(n.local, n.title + ' ' + a, stage + ' の地方大会');
        assert.equal(n.national, n.title + ' ' + b, stage + ' の全国大会');
      }
    }
  }
  assert.deepEqual(seen.sort(), Object.keys(C.timeline.stages).sort());
});

test('企画書の表（M7、D-063・D-065）：段の名前が段階ごとに config.tournament.tierLabels と同じ', () => {
  const t = tableAfter('### 結果とボーナス', 1);
  assert.deepEqual(t[0].slice(0, 4), ['段（下から）', '小学・中学・高校の結果（高校の例）', '大学の結果', '社会人の結果']);
  const rows = t.slice(1);
  const T = C.tournament;
  assert.equal(rows.length, T.tiers.length);
  // 小学・中学は「地方大会」を「地区大会」と読み替える（D-065 (1)）
  assert.ok(DESIGN.includes('小学・中学は「地方大会」を「地区大会」と読み替えます'), '企画書の読み替えの文が見つからない');
  const col = { high: 1, university: 2, workHigh: 3, workUniv: 3, elementary: 1, junior: 1 };
  for (const [stage, c] of Object.entries(col)) {
    const want = rows.map((r) => (stage === 'elementary' || stage === 'junior' ? r[c].replace(/地方大会/g, '地区大会') : r[c]));
    assert.deepEqual(Array.from(T.tierLabels[stage]), want, stage);
    want.forEach((w, i) => assert.equal(Dopa.view.tierLabel(i, stage), w, stage + ' ' + i));
  }
  assert.deepEqual(Object.keys(T.tierLabels).sort(), Object.keys(C.timeline.stages).sort());
  // 段階がわからないときの既定（tiers[i].label）は高校の名前
  rows.forEach((r, i) => assert.equal(T.tiers[i].label, r[1], '既定の名前 ' + i));
});

test('企画書の文（M7、D-061・M17、D-198）：タイトル画面の「ver 0.2」が view.versionLabel と同じ', () => {
  assert.ok(DESIGN.includes('「' + Dopa.view.versionLabel() + '」'), Dopa.view.versionLabel());
  assert.equal(Dopa.view.versionLabel(), 'ver 0.2');
});

test('企画書の版（M17 S1、D-198）：冒頭の「バージョン：」と config.meta.version が同じで、形が 0.2 か 0.2.1', () => {
  assert.match(C.meta.version, /^\d+\.\d+(\.\d+)?$/);
  const m = DESIGN.match(/^バージョン：(\S+)$/m);
  assert.ok(m, '企画書の冒頭に「バージョン：」の行がない');
  assert.equal(m[1], C.meta.version);
});

// M9（T-910、D-074〜D-078）：企画書の新しい表と config の照合。バランスで動かしうる値なので
// 上の FIXED（動かさない値）には入れない。
// T-916（D-085）：PO が企画書を T-910 の値と案B の指名ライン（75・82・86）に合わせたので todo を外した。
// config を動かしたら、企画書の表の更新（PO）が要ることをこのテストが落ちて知らせる
const M9_TABLES = [
  ['立場の倍率（少年野球チーム）', '| 少年野球チーム（小学） | 1.0倍 | 1.0倍 | 0.6倍 |', () => [C.schools.types.kids.growthRegular, C.schools.types.kids.growthBench, C.schools.types.kids.growthOut], [1.0, 1.0, 0.6]],
  ['立場の倍率（普通）', '| 普通 | 1.1倍 | 1.0倍 | 0.8倍 |', () => [C.schools.types.public.growthRegular, C.schools.types.public.growthBench, C.schools.types.public.growthOut], [1.1, 1.0, 0.8]],
  ['立場の倍率（強豪）', '| 強豪 | 1.4倍 | 0.9倍 | 0.3倍 |', () => [C.schools.types.elite.growthRegular, C.schools.types.elite.growthBench, C.schools.types.elite.growthOut], [1.4, 0.9, 0.3]],
  // D-085 の P3：「（仮）」が外れた
  ['小学の基準', '| 小学（少年野球チーム） | 15 |', () => C.schools.regularBase.elementary, 15],
  ['ベンチ入りの基準の幅', 'ベンチ入りを「基準−8」で', () => C.schools.benchOffset, -8],
  ['ベンチ入りの大会は半分', '控えとして出る（小学の小1〜小5は大会に出ない）。伸びとスカウト評価（大会の実績）は半分', () => [C.tournament.bench.growthMult, C.tournament.bench.scoutMult], [0.5, 0.5]],
  ['戦力外の基準（高卒社会人）', '| 4年目（22歳） | 56 |', () => C.draft.release.thresholds.workHigh, [44, 48, 52, 56]],
  ['戦力外の基準（大卒社会人）', '| 1年目（高卒19歳・大卒23歳） | 44 | 60 |', () => C.draft.release.thresholds.workUniv, [60]],
  ['伸びしろ補正（高卒社会人の22歳・23歳）', '高卒社会人の22歳は+2、23歳は+1', () => C.teammates.potentialAdjustByAge.workHigh, { 22: 2, 23: 1 }],
  // T-910 の調整1回目で 73・76・79 → 75・82・88（D-078 (6) の範囲）。D-085 の P1 案B で 75・82・86（T-916）。
  // T-1503（M15 の調整、D-173 (2)）で 78・85・89。PO が企画書の表を直した（310c4d2）ので todo を外した（T-1515、D-175 (2)）。
  // T-1603（M16 の調整、D-188 (3) ①）で 80・87・91。PO が企画書の表を直したので todo を外した。
  ['高卒社会人の指名ライン（21・22・23歳。T-1603 で 78・85・89 → 80・87・91）', '| 80・87・91 |', () => [C.draft.lines.workHigh, C.draft.linesByAge.workHigh[22], C.draft.linesByAge.workHigh[23]], [80, 87, 91]],
  // T-1603：高校・大学・大卒社会人の指名ライン（高校 77 はそのまま、大学 84 → 86、大卒社会人 90 → 92）。
  // 大学・大卒社会人も PO が企画書の表を直したので todo を外した
  ['高校の指名ライン（T-1603 でも 77 のまま）', '| 高校 | 18歳 | 全員 | 77 |', () => C.draft.lines.high, 77],
  ['大学の指名ライン（T-1603 で 84 → 86）', '| 大学 | 22歳 | 高校ドラフトで入団せず、高3終了時の総合が50以上 | 86 |', () => C.draft.lines.university, 86],
  ['大卒社会人の指名ライン（T-1603 で 90 → 92）', '| 社会人（大卒） | 24歳 | 大学ドラフトで入団しなかった（指名漏れか拒否） | 92 |', () => C.draft.lines.workUniv, 92],
];

for (const [name, phrase, read, value, todo] of M9_TABLES) {
  test('企画書の表（M9）：' + name, todo ? { todo } : {}, () => {
    assert.ok(DESIGN.includes(phrase), '企画書に「' + phrase + '」が見つからない');
    assert.deepEqual(JSON.parse(JSON.stringify(read())), value);
  });
}

// M14（T-1405、X4。D-152 (5)）：企画書「難易度モード」の表と config の照合。バランスで動かす値なので FIXED には入れない。
// T-1405 で値を変えた行（成長の補正・接待の指名ライン）は、PO が企画書の表を直した（728158a）ので todo を外した（D-152 (5)）。
// T-1503 で値を変えた行（成長の補正・接待の指名ライン）も、PO が企画書の表を直した（310c4d2）ので todo を外した（T-1515、D-175 (2)）。
// T-1603 で成長の補正（接待 0.85 → 0.86、超接待 0.65 → 0.66）を変えた行も、PO が企画書の表を直したので todo を外した。
// config を動かしたら、企画書の表の更新（PO）が要ることをこのテストが落ちて知らせる
const M14_MODE_TABLE = [
  ['能力の上限（全モード100。X4）', '| 能力の上限 | 100 | 100 | 100', () => [C.modes.normal.statCap, C.modes.easy.statCap, C.modes.veryEasy.statCap], [100, 100, 100]],
  ['成長の補正（T-1405 で接待 0.8 → 0.87、超接待 0.65 → 0.70。T-1503 で 0.85・0.65。T-1603 で 0.86・0.66）', '| 成長の補正（スロット・大会とも） | 1.0倍 | 0.86倍 | 0.66倍 |', () => [C.modes.normal.growthMult, C.modes.easy.growthMult, C.modes.veryEasy.growthMult], [1.0, 0.86, 0.66]],
  ['指名ライン（T-1405 で接待 −12 → −8。T-1503 で −10）', '| 指名ライン | 基準 | −10 | −18 |', () => [C.modes.normal.draftLineShift, C.modes.easy.draftLineShift, C.modes.veryEasy.draftLineShift], [0, -10, -18]],
  ['天才型（超接待は20%で中身は控えめ。T-1405 で変えていない）', '| 天才型 | 2% | 2% | 20%（中身は控えめ） |', () => [C.genius.normal.prob, C.genius.easy.prob, C.genius.veryEasy.prob, C.genius.veryEasy.initialBonus, C.genius.veryEasy.tripleOrBetterMult], [0.02, 0.02, 0.2, 5, 1.2]],
];

for (const [name, phrase, read, value, todo] of M14_MODE_TABLE) {
  test('企画書の表（M14、難易度モード）：' + name, todo ? { todo } : {}, () => {
    assert.ok(DESIGN.includes(phrase), '企画書に「' + phrase + '」が見つからない');
    assert.deepEqual(JSON.parse(JSON.stringify(read())), value);
  });
}

// M15（T-1501。D-167〜D-172）：企画書「改善の反映（M15）」と「進学先とレギュラー」の表と config の照合。
// 企画書にすでにある値（候補4つとその並び、部費ガチャの5段階の仮の値、超接待の寄せ方の仮の値、小学の大会の年）を確かめる。
// 部費ガチャ・超接待の寄せ方は T-1503 で動かしうる値なので FIXED には入れない。config を動かしたら、
// 企画書の表の更新（PO）が要ることをこのテストが落ちて知らせる
const POOR_ROW = (l) => [l.prob, l.growthMult, Boolean(l.zone)];
const M15_TABLES = [
  ['進学先の候補は4つ・いつも同じ並び（Y3）', '候補を**普通・急成長新設・無名・強豪の4つ全部**にする', () => [C.schools.offerCount, C.schools.offerOrder], [4, ['public', 'rising', 'poor', 'elite']]],
  ['小学の大会は小1〜小6（Y2）', '**レギュラーなら小1〜小6の毎年出る**', () => [C.timeline.stages.elementary.tournamentYears, C.schools.types.kids.tournamentFromYear], [[1, 2, 3, 4, 5, 6], 1]],
  ['小学の大会のベンチ入りは小6だけ（Y2）', '小6は今までどおりレギュラーとベンチ入りが出る', () => C.schools.types.kids.benchTournamentFromYear, 6],
  // T-1503（M15 の調整、D-173 (4)）：大当たり年 1.8 → 2.0倍、ハズレ年 0.5 → 0.45倍（期待値 0.945）。PO が企画書を直した（310c4d2）ので todo を外した（T-1515）
  // T-1603 の再調整（M16、I6 の帯）：大当たり年 2.0 → 1.6倍、当たり年 20% → 15%・1.25 → 1.45倍、ふつうの年 35% → 40%、
  // ハズレ年 0.45 → 0.5倍（期待値 0.9375）。超接待の確率は変えていない。PO が企画書の表を直したので todo を外した
  ['部費ガチャ：大当たり年（Y4。T-1503 で 1.8 → 2.0倍。T-1603 で 1.6倍）', '| 大当たり年（伝説のOBがコーチに来た） | 10% | 20% | 1.6倍、さらにドパゾーン突入 |', () => [POOR_ROW(C.schools.poorLuck[0]), C.modes.veryEasy.luck.poorLuckProbs[0]], [[0.1, 1.6, true], 0.2]],
  ['部費ガチャ：当たり年（Y4。T-1603 で 20% → 15%、1.25 → 1.45倍）', '| 当たり年（OB会から差し入れ） | 15% | 30% | 1.45倍 |', () => [POOR_ROW(C.schools.poorLuck[1]), C.modes.veryEasy.luck.poorLuckProbs[1]], [[0.15, 1.45, false], 0.3]],
  ['部費ガチャ：ふつうの年（Y4。T-1603 で 35% → 40%）', '| ふつうの年 | 40% | 33% | 1.0倍 |', () => [POOR_ROW(C.schools.poorLuck[2]), C.modes.veryEasy.luck.poorLuckProbs[2]], [[0.4, 1.0, false], 0.33]],
  ['部費ガチャ：ハズレ年（Y4。T-1503 で 0.5 → 0.45倍。T-1603 で 0.5倍）', '| ハズレ年（部費が足りない） | 30% | 15% | 0.5倍 |', () => [POOR_ROW(C.schools.poorLuck[3]), C.modes.veryEasy.luck.poorLuckProbs[3]], [[0.3, 0.5, false], 0.15]],
  ['部費ガチャ：大ハズレ年（Y4）', '| 大ハズレ年（部費が尽きた） | 5% | 2% | 0.2倍 |', () => [POOR_ROW(C.schools.poorLuck[4]), C.modes.veryEasy.luck.poorLuckProbs[4]], [[0.05, 0.2, false], 0.02]],
  ['超接待の基準の寄せ方（Y5）', '学校の基準の総合を下げる（仮 −5）', () => C.modes.veryEasy.luck.regularBaseShift, -5],
  ['超接待の大会の寄せ方（Y5）', 'いちばん下の段（地方で敗退・リーグ4位以下）の確率を3割減らし', () => C.modes.veryEasy.luck.tournamentLowCut, 0.3],
  ['通常の部費ガチャの期待値（Y4。T-1503 で約0.945。T-1603 で約0.94）', '約0.94（0.9375）', () => Math.round(C.schools.poorLuck.reduce((a, l) => a + l.prob * l.growthMult, 0) * 10000) / 10000, 0.9375],
];

for (const [name, phrase, read, value, todo] of M15_TABLES) {
  test('企画書の表（M15）：' + name, todo ? { todo } : {}, () => {
    assert.ok(DESIGN.includes(phrase), '企画書に「' + phrase + '」が見つからない');
    assert.deepEqual(JSON.parse(JSON.stringify(read())), value);
  });
}

// M15 で測ってから PO が企画書を直す値（D-172 (3)。「測った値が出たら、PO が本書の数値を直す」）。
// T-1501 では仮の値で todo だった。T-1503 の調整のあと PO が企画書を直した（310c4d2）ので照合する（T-1515、D-175 (1)(2)）

// 企画書「進学先とレギュラー」の小学の文：学年ごとの基準・ロジスティックの幅・ベンチ入りの基準。
// 文の数値は config から組み立てる（企画書の負の数は全角の「−」）
test('企画書の表（M15）：小学の学年ごとの基準と幅、ベンチ入りの基準（Y2。23・23・23・23.5・24・24.5、幅1.5、−12）', () => {
  const S = C.schools;
  const minus = (v) => (v < 0 ? '−' + -v : String(v));
  const phrases = [
    '小1〜小6で ' + S.regularBaseByYear.elementary.join('・') + '（`regularBaseByYear.elementary`）',
    '（ロジスティックの幅 ' + S.regularLogisticScaleByStage.elementary + '。ほかの段階は' + S.regularLogisticScale + '）',
    'ベンチ入りの基準は「基準' + minus(S.benchOffsetByStage.elementary) + '」（ほかの段階は' + minus(S.benchOffset) + '）',
  ];
  for (const ph of phrases) assert.ok(DESIGN.includes(ph), '企画書に「' + ph + '」が見つからない');
  // 小1〜小6 の6学年ぶん、学年が上がるほど基準は下がらない
  const by = S.regularBaseByYear.elementary;
  assert.equal(by.length, C.timeline.stages.elementary.spins);
  for (let i = 1; i < by.length; i++) assert.ok(by[i] >= by[i - 1], '小' + (i + 1));
  // 企画書の値（D-175 (1) で確定）
  assert.deepEqual(Array.from(by), [23, 23, 23, 23.5, 24, 24.5]);
  assert.deepEqual([S.regularLogisticScaleByStage.elementary, S.benchOffsetByStage.elementary], [1.5, -12]);
});

// 企画書「進学先とレギュラー」の立場の割合の表（通常モード・チームメイトなし、その段階の全部の年）の小学の行を、
// 同じエンジンの sim で測った値と突き合わせる。表の値は四捨五入なので、人数の少ない測定との差を幅で許す
test('企画書の表（M15）：立場の割合の表の小学の行（M15 の調整のあとの測定 50%・48%・1.5%）', () => {
  const m = DESIGN.match(/^\| 小学 \| ([\d.]+)% \| ([\d.]+)% \| ([\d.]+)% \|$/m);
  assert.ok(m, '企画書に立場の割合の表の小学の行が見つからない');
  assert.ok(DESIGN.includes('立場の割合は次のとおりです（1年から確定の学校はレギュラーに数える。M15 の調整のあとの測定）'), '表の前の文');
  const want = { regular: Number(m[1]) / 100, bench: Number(m[2]) / 100, out: Number(m[3]) / 100 };
  assert.deepEqual(want, { regular: 0.5, bench: 0.48, out: 0.015 });
  assert.ok(!DESIGN.includes('| 小学 | 91% | 8% | 0.5% |'), 'M9 の測定値の行が残っていない');
  const got = Dopa.sim.run({ n: 3000, seed: 1515, mode: 'normal', teammateBonus: 0 }, C).extra.roles.elementary;
  assert.equal(got.years, 3000 * C.timeline.stages.elementary.spins);
  const tol = { regular: 0.02, bench: 0.02, out: 0.005 };
  for (const k of Object.keys(want)) assert.ok(Math.abs(got[k] - want[k]) <= tol[k], k + '：測定 ' + got[k] + '、企画書 ' + want[k]);
});
