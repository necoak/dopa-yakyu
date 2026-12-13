'use strict';
// T-108：表示の補助（src/engine/view.js、公開名 Dopa.view）
// docs/api.md 10節。D-022（表示は切り捨て、ランクも切り捨てた値で決める）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');

const Dopa = loadEngine();
const C = Dopa.config;
const V = Dopa.view;
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);

test('statValue・rank：切り捨て。79.9 は 79 で A、80 で S（D-022）。100.99 は S、101 で SS（M14、X5）', () => {
  assert.equal(V.statValue(79.9), 79);
  assert.equal(V.statValue(0.5), 0);
  assert.equal(V.rank(79.9), 'A');
  assert.equal(V.rank(80), 'S');
  assert.equal(V.rank(100), 'S');
  assert.equal(V.rank(100.99), 'S', '切り捨てて100は S');
  assert.equal(V.rank(101), 'SS');
  assert.equal(V.rank(120), 'SS');
  assert.equal(V.rank(69.99), 'B');
  assert.equal(V.rank(19.9), 'G');
  assert.equal(V.rank(0), 'G');
  for (const r of C.stats.ranks) assert.equal(V.rank(r.min), r.rank);
});

test('overall・overallRank：全能力の平均（規則と同じ値）', () => {
  const stats = { contact: 80, power: 79.9, speed: 70, arm: 70, defense: 70, eye: 70 };
  assert.ok(Math.abs(V.overall(stats) - 439.9 / 6) < 1e-12);
  assert.equal(V.overall(stats), Dopa.core.draft.overall(stats));
  assert.equal(V.overallRank(stats), 'A');
});

test('velocityKmh：110 + 数値 × 0.5 を切り捨て、最大170（M14、X5。100 で 160、120 で 170）', () => {
  assert.equal(V.velocityKmh(40), 130);
  assert.equal(V.velocityKmh(41), 130);
  assert.equal(V.velocityKmh(41.9), 130);
  assert.equal(V.velocityKmh(42), 131);
  assert.equal(V.velocityKmh(0), 110);
  assert.equal(V.velocityKmh(100), 160);
  assert.equal(V.velocityKmh(110), 165);
  assert.equal(V.velocityKmh(120), 170);
  assert.equal(V.velocityKmh(150), 170);
});

test('gradeLabel：小1〜小6、中1〜中3、高1〜高3、大1〜大4、社会人1年目〜', () => {
  assert.equal(V.gradeLabel('elementary', 1), '小1');
  assert.equal(V.gradeLabel('elementary', 6), '小6');
  assert.equal(V.gradeLabel('junior', 3), '中3');
  assert.equal(V.gradeLabel('high', 2), '高2');
  assert.equal(V.gradeLabel('university', 4), '大4');
  assert.equal(V.gradeLabel('workHigh', 1), '社会人1年目');
  assert.equal(V.gradeLabel('workUniv', 2), '社会人2年目');
  assert.throws(() => V.gradeLabel('nope', 1));
});

test('abilityLabel・abilityKind：config の名前と種類', () => {
  assert.equal(V.abilityLabel('talent:power'), '長打の才');
  assert.equal(V.abilityLabel('talent:velocity'), '剛腕の才');
  assert.equal(V.abilityLabel('bigStage'), '大舞台の申し子');
  assert.equal(V.abilityLabel('plateau'), '伸び悩み');
  assert.equal(V.abilityLabel('unknown'), 'unknown');
  assert.equal(V.abilityKind('talent:eye'), 'talent');
  assert.equal(V.abilityKind('zoneBody'), 'rare');
  assert.equal(V.abilityKind('chokes'), 'minus');
  assert.equal(V.abilityKind('talent:nope'), null);
});

test('routeLabel・draftRankLabel', () => {
  assert.equal(V.routeLabel('high', true), '高卒');
  assert.equal(V.routeLabel('university', true), '大卒');
  assert.equal(V.routeLabel('workHigh', true), '高卒社会人');
  assert.equal(V.routeLabel('workUniv', true), '大卒社会人');
  assert.equal(V.routeLabel('workUniv', false), '引退');
  for (let r = 1; r <= 6; r++) assert.equal(V.draftRankLabel(r), r + '位');
  assert.equal(V.draftRankLabel(null), '指名なし');
  // D-055：育成はない（表示名も config にない）
  assert.equal(C.draft.developmentLabel, undefined);
});

test('sortPlayers：new・old・eval・overall。新しい配列を返し、元は変えない', () => {
  const a = makeSaved(C, { id: 'pa', createdAt: 3, overall: 60, potentialAdjust: 8 }); // 68
  const b = makeSaved(C, { id: 'pb', createdAt: 1, overall: 62, potentialAdjust: 3, route: 'university' }); // 65
  const c = makeSaved(C, { id: 'pc', createdAt: 2, overall: 65, potentialAdjust: 0, route: 'workUniv' }); // 65
  const d = makeSaved(C, { id: 'pd', createdAt: 2, overall: 50, mode: 'easy', potentialAdjust: 8 }); // 接待は補正0 → 50
  const list = [a, b, c, d];
  const before = json(list);
  const ids = (xs) => xs.map((x) => x.id).join(',');
  assert.equal(ids(V.sortPlayers(list, 'new')), 'pa,pd,pc,pb', '同じ作成日時は後から保存したほうが先');
  assert.equal(ids(V.sortPlayers(list, 'old')), 'pb,pc,pd,pa');
  assert.equal(ids(V.sortPlayers(list, 'eval')), 'pa,pc,pb,pd', '同じ評価は後から保存したほうが先');
  assert.equal(ids(V.sortPlayers(list, 'overall')), 'pc,pb,pa,pd');
  assert.equal(ids(V.sortPlayers(list)), ids(V.sortPlayers(list, 'new')));
  assert.notEqual(V.sortPlayers(list, 'new'), list);
  deq(list, before);
  deq(V.sortPlayers([], 'eval'), []);
});
