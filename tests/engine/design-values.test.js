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
  ['abilities.talent.doubleOrBetterMult', 1.3, '特殊能力 ＞ 一覧（〇〇の才）', '二塁打以上の確率が1.3倍'],
  ['abilities.rare.practiceDemon.missMult', 0.5, '特殊能力 ＞ 一覧（練習の鬼）', '| 練習の鬼 | 空振りの確率が半分'],
  ['abilities.minus.injuryProne.yearlyProb', 0.05, '特殊能力 ＞ 一覧（ケガがち）', '| ケガがち | 毎年5%で'],
  ['startingAbilities.talentProb', 0.3, '選手作成 ＞ 最初から持つ特殊能力', '30%で通常の特殊能力を1つ'],
  ['startingAbilities.minusProb', 0.1, '選手作成 ＞ 最初から持つ特殊能力', '10%でマイナス能力を1つ'],
  // T-502 で企画書に値が入った（「どちらになるかは50%ずつの抽選」）
  ['player.pitcherPowerStyleProb', 0.5, '選手作成 ＞ 初期能力（投手は速球派か技巧派）', '50%ずつの抽選'],
  // M6（T-601）：ユーザーの返事にもとづく決定の値（D-055・D-056・D-058）。入団時の伸びは仮の値（D-056、暫定）で、
  // 変えるのは PO（docs/dev-plan.md 5節の「調整で動かしてよい」値ではない）
  ['save.maxPlayers', 20, '実装方針とMVPスコープ ＞ 技術方針（D-058）', '保存できる選手は20人まで'],
  ['draft.rankTiers.4.minMargin', -1, '進路とドラフト ＞ 指名ライン（指名順位の表。D-055）', '| −1以上 | 5位 |'],
  ['draft.rankTiers.5.rank', 6, '進路とドラフト ＞ 指名ライン（指名順位の表。D-055）', '| それ未満（−3未満を含む） | 6位 |'],
  ['draft.joinBonusByRank.0', 3, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 1位 | +3 |'],
  ['draft.joinBonusByRank.1', 2, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 2位・3位 | +2 |'],
  ['draft.joinBonusByRank.2', 2, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 2位・3位 | +2 |'],
  ['draft.joinBonusByRank.3', 1, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 4位〜6位 | +1 |'],
  ['draft.joinBonusByRank.5', 1, '進路とドラフト ＞ 指名されたときの伸び（D-056）', '| 4位〜6位 | +1 |'],
  ['teammates.potentialAdjust.high', 8, 'バランス設計 ＞ 社会人ルートが有利になりすぎない仕掛け（伸びしろ補正）', '| 高卒（18歳） | +8 |'],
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
