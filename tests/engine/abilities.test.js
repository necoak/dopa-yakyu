'use strict';
// T-106：特殊能力の効果（src/engine/abilities.js）。スロットに効くものは slot.test.js、ゾーン体質は zone.test.js
// 企画書：特殊能力 ＞ 一覧（スカウト評価の列、スカウト注目株、大舞台の申し子、本番に弱い、頼れる先輩、伸び悩み）
// 決定：D-020（頼れる先輩の+2%も上限15%に含める、伸び悩みは大学と社会人）、D-023（大舞台の申し子・本番に弱いの仮の値）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { assertRate, json } = require('./helpers/stats.js');

const Dopa = loadEngine();
const C = Dopa.config;
const R = Dopa.core.rng;
const A = Dopa.core.abilities;
const S = Dopa.core.slot;

const EPS = 1e-12;
const entry = (id) => A.makeEntry(id, 'start', null, 0, null);

test('スカウト評価の補正：通常+0.5、レア+1、マイナス−1（一覧の表）', () => {
  for (const stat of Object.keys(C.abilities.talent.names)) assert.equal(A.scoutOf(A.talentId(stat)), 0.5, stat);
  for (const id of A.rareIds()) assert.equal(A.scoutOf(id), id === 'scoutFavorite' ? 3 : 1, id);
  for (const id of A.minusIds()) assert.equal(A.scoutOf(id), -1, id);
  assert.equal(A.scoutOf('unknown'), 0);
});

test('スカウト注目株：一覧の+1に加えて、スカウト評価がさらに+2（合計+3）', () => {
  assert.equal(A.scoutBonus(['scoutFavorite']), 3);
  assert.equal(A.scoutBonus([entry('scoutFavorite')]), 3, 'AbilityEntry の配列でもよい');
  assert.equal(C.abilities.rare.scoutFavorite.extraScout, 2);
});

test('スカウト評価の補正の合計：持っている能力の補正を足す', () => {
  assert.equal(A.scoutBonus([]), 0);
  assert.equal(A.scoutBonus(undefined), 0);
  assert.equal(A.scoutBonus(['talent:power', 'talent:arm', 'bigStage', 'chokes']), 0.5 + 0.5 + 1 - 1);
  assert.equal(A.scoutBonus(['talent:velocity', 'scoutFavorite', 'limitless', 'injuryProne', 'plateau']), 0.5 + 3 + 1 - 1 - 1);
  // 5つ全部レアで最大
  assert.equal(A.scoutBonus(['practiceDemon', 'bigStage', 'scoutFavorite', 'zoneBody', 'limitless']), 7);
});

test('大舞台の申し子：地方ベスト8以上の確率にかける倍率（持っていなければ1）', () => {
  assert.equal(A.tournamentUpperMult([]), 1);
  assert.equal(A.tournamentUpperMult(['chokes']), 1);
  assert.equal(A.tournamentUpperMult(['bigStage']), C.abilities.rare.bigStage.tournamentUpperMult);
  assert.equal(A.tournamentUpperMult([entry('bigStage')]), 1.3);
});

test('本番に弱い：持っていなければ、または地方で敗退なら何もしない（乱数を引かない）', () => {
  const rng = R.create(1);
  for (let tier = 0; tier <= 4; tier++) {
    const res = A.applyChoke(tier, ['bigStage'], rng);
    assert.deepEqual(json({ tier: res.tier, naturalTier: res.naturalTier, choked: res.choked }), { tier, naturalTier: tier, choked: false });
    assert.deepEqual(json(res.rng), json(rng));
  }
  const out = A.applyChoke(0, ['chokes'], rng);
  assert.equal(out.tier, 0);
  assert.equal(out.choked, false);
  assert.deepEqual(json(out.rng), json(rng));
});

test('本番に弱い：地方ベスト8以上では25%で1段下がる（D-023）', () => {
  const n = 40000;
  for (let tier = 1; tier <= 4; tier++) {
    let rng = R.create(10 + tier);
    let choked = 0;
    for (let i = 0; i < n; i++) {
      const res = A.applyChoke(tier, [entry('chokes')], rng);
      rng = res.rng;
      assert.equal(res.naturalTier, tier);
      if (res.choked) {
        choked++;
        assert.equal(res.tier, tier - 1);
      } else assert.equal(res.tier, tier);
    }
    assertRate(choked, n, C.abilities.minus.chokes.dropProb, `段${tier}`);
  }
});

test('本番に弱い：同じ乱数なら同じ結果、乱数を書き換えない', () => {
  const rng = R.create(5);
  const before = json(rng);
  const a = A.applyChoke(3, ['chokes'], rng);
  const b = A.applyChoke(3, ['chokes'], rng);
  assert.deepEqual(json(a), json(b));
  assert.deepEqual(json(rng), before);
  assert.notDeepEqual(json(a.rng), before);
});

test('頼れる先輩：チームメイトの成長ボーナスに+2%（持っていなければ0）', () => {
  assert.equal(A.teammateBonusAdd([]), 0);
  assert.equal(A.teammateBonusAdd(['bigStage']), 0);
  assert.equal(A.teammateBonusAdd(['reliableSenior']), 0.02);
  assert.equal(A.teammateBonusAdd([entry('reliableSenior')]), C.abilities.rare.reliableSenior.teammateBonusAdd);
});

test('伸び悩み：大学以降（大学・社会人）の成長型の倍率から0.1を引き、高校までは変わらない（D-020）', () => {
  for (const type of Object.keys(C.growthTypes)) {
    for (const stage of Object.keys(C.timeline.stages)) {
      const plain = S.growthMult({ growthType: type, stage, abilities: [], mode: 'normal' }).multParts.growthType;
      const got = S.growthMult({ growthType: type, stage, abilities: ['plateau'], mode: 'normal' }).multParts.growthType;
      const later = ['university', 'workHigh', 'workUniv'].includes(stage);
      assert.ok(Math.abs(got - (later ? plain - 0.1 : plain)) < EPS, `${type} ${stage}`);
    }
  }
});

test('特殊能力を除く：元の配列は変えず、持っていなければそのまま', () => {
  const list = [entry('chokes'), entry('bigStage')];
  const snapshot = json(list);
  const r1 = A.remove(list, 'chokes');
  assert.equal(r1.removed, true);
  assert.deepEqual(json(r1.abilities.map((a) => a.id)), ['bigStage']);
  assert.deepEqual(json(list), snapshot);
  const r2 = A.remove(list, 'plateau');
  assert.equal(r2.removed, false);
  assert.equal(r2.abilities, list);
});
