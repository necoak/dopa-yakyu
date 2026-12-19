'use strict';
// T-801（M8）：チームメイトの重複の禁止とポジションの相性（src/engine/teammates.js）、始めるまでの「戻る」（src/engine/game.js）、
//   表示の補助（src/engine/view.js の teammateMatchLabel・bonusText）
// 企画書：チームメイト ＞ 成長ボーナス（相性の表）、画面構成・UI ＞ 始めるまでの「戻る」
// 決定：D-067（同じ選手を2つ以上の枠に選べない）、D-068（ポジションの相性の倍率）、D-070（戻る）、D-071（実装の形）
// docs/api.md 4節（TeammateEntry.match、setup.prev）、5節（chooseTeammates の重複、back）、6節（canBack）、7節（back は乱数を引かない）、
//   8節（teammatesJoined の match・mult・baseBonus・bonus、wentBack）、9節（teammateMatch・teammateBonusTotalFor）、10節（teammateMatchLabel・bonusText）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/load-engine.js');
const { json } = require('./helpers/stats.js');
const { makeSaved } = require('./helpers/saved.js');

const Dopa = loadEngine();
const C = Dopa.config;
const E = Dopa.engine;
const V = Dopa.view;
const T = Dopa.core.teammates;
const SIM = Dopa.sim;
const EPS = 1e-12;
const POSITIONS = Object.keys(C.player.positions);
const deq = (a, b, msg) => assert.deepEqual(json(a), json(b), msg);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < EPS, (msg || '') + ' ' + a + ' ≠ ' + b);

function codeOf(fn) {
  try {
    fn();
  } catch (e) {
    return e.code || 'NO_CODE:' + e.message;
  }
  return null;
}

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

// 高卒（伸びしろ補正 +8）の通常モードの選手。総合でランクを決める：72 → S、62 → A、52 → B、42 → C、32 → D
const OVERALL_OF_RANK = { S: 72, A: 62, B: 52, C: 42, D: 32 };
function mate(id, rank, position, over) {
  const pos = position || 'short';
  const kind = C.player.positions[pos].kind;
  return makeSaved(C, Object.assign({ id, name: '先輩' + id.slice(-1), kind, position: pos, overall: OVERALL_OF_RANK[rank] }, over || {}));
}
// 相性を決める自分（kind と position だけを読む）
function self(position, pitcherStyle) {
  const kind = C.player.positions[position].kind;
  return { kind, position, pitcherStyle: kind === 'pitcher' ? pitcherStyle || 'power' : null };
}

function expectedType(a, b) {
  if (a === b) return 'same';
  const ka = C.player.positions[a].kind;
  const kb = C.player.positions[b].kind;
  return ka === kb ? 'otherField' : 'cross';
}

// newGame → モード → 選手作成まで進めた state（phase: 'teammates'）
function teammatesState(seed, position, mode) {
  let s = E.newGame({ seed }).state;
  s = E.step(s, { type: 'chooseMode', mode: mode || 'normal' }).state;
  return E.step(s, { type: 'createPlayer', name: 'ドパ太郎', position }).state;
}

// ---------------------------------------------------------------------------
// 相性（teammateMatch）
// ---------------------------------------------------------------------------

test('config：positionMatch は同じ 1.5・違う守備位置 0.75・投手と野手 0.5 と表示の名前（D-068、docs/api.md 16節）', () => {
  deq(C.teammates.positionMatch, {
    same: { mult: 1.5, label: '同じポジション' },
    otherField: { mult: 0.75, label: '守備位置が違う' },
    cross: { mult: 0.5, label: '投手と野手' },
  });
  // 参照モードでは変えない
  deq(Dopa.createConfig(Dopa.configPatches.reference).teammates.positionMatch, C.teammates.positionMatch);
});

test('相性の全組：7つの守備位置 × 7つ（同じなら same、野手どうしで違えば otherField、投手と野手は cross）', () => {
  const seen = { same: 0, otherField: 0, cross: 0 };
  for (const mine of POSITIONS) {
    for (const theirs of POSITIONS) {
      const m = E.teammateMatch(self(mine), mate('pm1', 'A', theirs));
      const type = expectedType(mine, theirs);
      assert.equal(m.type, type, mine + ' × ' + theirs);
      assert.equal(m.mult, C.teammates.positionMatch[type].mult);
      near(m.baseBonus, C.teammates.bonusByRank.A);
      near(m.bonus, C.teammates.bonusByRank.A * m.mult, mine + ' × ' + theirs);
      deq(Object.keys(m).sort(), ['baseBonus', 'bonus', 'mult', 'type']);
      seen[type]++;
    }
  }
  // 同じ 7組、野手どうしの違う守備位置 6×5 = 30組、投手と野手 6×2 = 12組
  deq(seen, { same: 7, otherField: 30, cross: 12 });
});

test('相性：投手どうしは速球派・技巧派の組み合わせによらず same（4通り）', () => {
  for (const mine of ['power', 'finesse']) {
    for (const theirs of ['power', 'finesse']) {
      const m = E.teammateMatch(self('pitcher', mine), mate('pm1', 'S', 'pitcher', { pitcherStyle: theirs }));
      assert.equal(m.type, 'same', mine + ' × ' + theirs);
      assert.equal(m.mult, 1.5);
      near(m.bonus, 0.075);
    }
  }
});

test('相性：企画書の例（A評価 +4%）は同じ +6%、違う守備位置 +3%、投手と野手 +2%', () => {
  near(E.teammateMatch(self('short'), mate('pm1', 'A', 'short')).bonus, 0.06);
  near(E.teammateMatch(self('short'), mate('pm1', 'A', 'catcher')).bonus, 0.03);
  near(E.teammateMatch(self('short'), mate('pm1', 'A', 'pitcher')).bonus, 0.02);
  near(E.teammateMatch(self('pitcher'), mate('pm1', 'A', 'outfield')).bonus, 0.02);
});

test('相性：倍率は頼れる先輩の +2% を足した1人あたりのボーナスにかける', () => {
  const senior = mate('pm1', 'B', 'short', { abilities: ['reliableSenior'] }); // 3% + 2% = 5%
  const add = C.abilities.rare.reliableSenior.teammateBonusAdd;
  for (const [pos, mult] of [['short', 1.5], ['first', 0.75], ['pitcher', 0.5]]) {
    const m = E.teammateMatch(self(pos), senior);
    near(m.baseBonus, C.teammates.bonusByRank.B + add);
    near(m.baseBonus, E.teammateEval(senior).bonus, 'baseBonus は teammateEval の bonus（相性の前）');
    near(m.bonus, (C.teammates.bonusByRank.B + add) * mult, pos);
  }
  // teammateEval の bonus は相性の前のまま
  near(E.teammateEval(senior).bonus, 0.05);
});

test('相性：倍率は config から読む。自分が読めないと例外', () => {
  const cfg = Dopa.createConfig({ teammates: { positionMatch: { same: { mult: 2 } } } });
  near(T.matchOf(self('short'), mate('pm1', 'A', 'short'), cfg).bonus, 0.08);
  // エンジンは別の vm コンテキストなので instanceof Error では比べない（コードのない例外）
  const plainError = (e) => e && typeof e.message === 'string' && e.code === undefined;
  for (const bad of [null, undefined, {}, { kind: 'batter' }, { position: 'short' }]) {
    assert.throws(() => E.teammateMatch(bad, mate('pm1', 'A')), plainError, JSON.stringify(bad));
    assert.throws(() => E.teammateBonusTotalFor(bad, [mate('pm1', 'A')]), plainError);
  }
  assert.throws(() => E.teammateMatch(self('short'), null), plainError);
});

test('継承率（inheritProb）は相性で変わらない：同じポジション +10% のまま（倍率を変えても同じ）', () => {
  const me = self('short');
  const entry = T.toEntry(mate('pm1', 'A', 'short'), me);
  const cfg = Dopa.createConfig({ teammates: { positionMatch: { same: { mult: 3 } } } });
  near(T.inheritProb(me, entry), C.teammates.inherit.baseProb + C.teammates.inherit.samePositionAdd + C.teammates.inherit.highSchoolDraftedAdd);
  near(T.inheritProb(me, entry, cfg), T.inheritProb(me, entry));
});

// ---------------------------------------------------------------------------
// 合計（teammateBonusTotalFor）と上限
// ---------------------------------------------------------------------------

test('合計：相性をかけたあとの和に上限15%（B評価3人が同じポジションで +13.5%、違えば下がる）', () => {
  const me = self('short');
  const b3 = ['pm1', 'pm2', 'pm3'].map((id) => mate(id, 'B', 'short'));
  near(E.teammateBonusTotalFor(me, b3), 0.135);
  near(E.teammateBonusTotalFor(me, ['pm1', 'pm2', 'pm3'].map((id) => mate(id, 'B', 'first'))), 0.0675);
  near(E.teammateBonusTotalFor(me, ['pm1', 'pm2', 'pm3'].map((id) => mate(id, 'B', 'pitcher'))), 0.045);
  // 混ぜた場合：同じ 4.5% + 違う守備位置 2.25% + 投手 1.5%
  near(E.teammateBonusTotalFor(me, [mate('pm1', 'B', 'short'), mate('pm2', 'B', 'catcher'), mate('pm3', 'B', 'pitcher')]), 0.0825);
  assert.equal(E.teammateBonusTotalFor(me, []), 0);
  // 相性なしの合計（teammateBonusTotal）は M7 までの値のまま
  near(E.teammateBonusTotal(b3), 0.09);
});

test('上限：A評価以上3人が同じポジションなら 0.15（上限 0.15 の config）。かける前の和は上限を超えないのに、かけたあとで超える組も 0.15', () => {
  // M16（T-1601、Q2・D-184）：既定は上限なし（null）。上限 0.15 は M15 の値の config で確かめる（上限なしは下と m16-t1601）
  const M15 = Dopa.createConfig({ teammates: { bonusCap: 0.15 } });
  const me = self('catcher');
  const cap = M15.teammates.bonusCap;
  for (const ranks of [['A', 'A', 'A'], ['S', 'A', 'A'], ['S', 'S', 'S']]) {
    const list = ranks.map((r, i) => mate('pm' + i, r, 'catcher'));
    assert.equal(E.teammateBonusTotalFor(me, list, M15), cap, ranks.join(''));
    assert.ok(E.teammateBonusTotal(list, M15) <= cap, '相性の前は上限以内');
  }
  // かける前 12%（A×3）は上限未満、かけたあと 18% → 15%
  const aaa = ['pm1', 'pm2', 'pm3'].map((id) => mate(id, 'A', 'catcher'));
  near(E.teammateBonusTotal(aaa, M15), 0.12);
  assert.ok(0.12 * 1.5 > cap);
  assert.equal(E.teammateBonusTotalFor(me, aaa, M15), cap);
  // B・B・A：かける前 10%、かけたあと 15%（ちょうど）
  near(E.teammateBonusTotalFor(me, [mate('pm1', 'B', 'catcher'), mate('pm2', 'B', 'catcher'), mate('pm3', 'A', 'catcher')], M15), cap);
  // M16（上限なし）：かけたあとの和をそのまま（A×3 同じポジションで 18%、S×3 で 22.5%）
  near(E.teammateBonusTotalFor(me, aaa), 0.18);
  near(E.teammateBonusTotalFor(me, ['pm1', 'pm2', 'pm3'].map((id) => mate(id, 'S', 'catcher'))), 0.225);
});

// ---------------------------------------------------------------------------
// chooseTeammates：state.teammateBonus、TeammateEntry.match、teammatesJoined
// ---------------------------------------------------------------------------

test('chooseTeammates：state.teammateBonus は teammateBonusTotalFor と同じ。各人に match、teammatesJoined に match・mult・baseBonus・bonus', () => {
  for (const pos of POSITIONS) {
    const st = teammatesState(31, pos);
    const mates = [mate('pm1', 'S', 'short', { abilities: ['reliableSenior'] }), mate('pm2', 'B', 'pitcher', { pitcherStyle: 'finesse' }), mate('pm3', 'D', 'outfield')];
    const r = E.step(st, { type: 'chooseTeammates', teammates: mates });
    const me = r.state.player;
    assert.equal(me.position, pos);
    assert.equal(r.state.teammateBonus, E.teammateBonusTotalFor(me, mates), pos);
    deq(r.state.teammates.map((t) => t.match), mates.map((m) => E.teammateMatch(me, m)));
    const ev = r.events[0];
    assert.equal(ev.type, 'teammatesJoined');
    assert.equal(ev.bonusTotal, r.state.teammateBonus);
    ev.teammates.forEach((t, i) => {
      const m = E.teammateMatch(me, mates[i]);
      deq(t, { id: mates[i].id, name: mates[i].name, evalRank: E.teammateEval(mates[i]).rank, match: m.type, mult: m.mult, baseBonus: m.baseBonus, bonus: m.bonus });
      deq(Object.keys(t), ['id', 'name', 'evalRank', 'match', 'mult', 'baseBonus', 'bonus']);
      assert.equal(t.match, expectedType(pos, mates[i].position));
    });
  }
});

test('chooseTeammates：sim の固定値（newGame の teammateBonus）があれば相性によらずその値', () => {
  let s = E.newGame({ seed: 5, teammateBonus: 0.09 }).state;
  s = E.step(s, { type: 'chooseMode', mode: 'normal' }).state;
  s = E.step(s, { type: 'createPlayer', name: 'ドパ', position: 'short' }).state;
  const r = E.step(s, { type: 'chooseTeammates', teammates: ['pm1', 'pm2', 'pm3'].map((id) => mate(id, 'S', 'short')) });
  assert.equal(r.state.teammateBonus, 0.09);
  // M16（T-1601、D-184）：上限なしなので S×3 同じポジションの合計 22.5% をそのまま
  near(r.events[0].bonusTotal, 0.225, 'イベントは選んだチームメイトの合計');
});

test('相性のあとの合計がスピンの倍率（1 + 合計）と大会の倍率（1 + 4 × 合計）に効く', () => {
  const mates = ['pm1', 'pm2', 'pm3'].map((id) => mate(id, 'B', 'short'));
  let differed = 0;
  let tournaments = 0;
  for (let i = 0; i < 6; i++) {
    let s = teammatesState(900 + i, 'short');
    s = E.step(s, { type: 'chooseTeammates', teammates: mates }).state;
    const total = E.teammateBonusTotalFor(s.player, mates);
    near(total, 0.135);
    assert.equal(s.teammateBonus, total);
    while (s.phase !== 'result') {
      const action = SIM.autoAction(s, {});
      const r = E.step(s, action);
      if (action.type === 'spin') near(r.events[0].multParts.teammates, 1 + total);
      if (action.type === 'playTournament') {
        tournaments++;
        const c = s.career;
        const input = { player: s.player, mode: s.mode, stage: c.stage, year: c.year, schoolType: c.school.type, teammateBonus: total, bestTier: c.stages[c.stages.length - 1].bestTier, role: c.role };
        const expected = Dopa.core.tournament.play(input, s.rng, C);
        deq(r.events[0], expected.event, '大会は相性のあとの合計で引く');
        near(Dopa.core.tournament.upperMult({ teammateBonus: total, abilities: [] }, C).teammates, 1 + C.teammates.tournament.perBonus * total);
        // 相性の前の合計（9%）なら確率が違う
        const before = Dopa.core.tournament.distFor({ schoolType: c.school.type, teammateBonus: E.teammateBonusTotal(mates), abilities: [] }, C);
        const after = Dopa.core.tournament.distFor({ schoolType: c.school.type, teammateBonus: total, abilities: [] }, C);
        if (json(before) !== json(after) && before.some((p, k) => Math.abs(p - after[k]) > 1e-9)) differed++;
      }
      s = r.state;
    }
  }
  assert.ok(tournaments > 0);
  assert.equal(differed, tournaments, '相性の前と後で大会の確率が違う');
});

// ---------------------------------------------------------------------------
// 重複（D-067）
// ---------------------------------------------------------------------------

test('重複：同じ選手を2人・3人、同じ id で中身の違う2人は BAD_ACTION。state は変わらない', () => {
  const st = deepFreeze(teammatesState(41, 'short'));
  const snap = JSON.stringify(st);
  const a = mate('pdup1', 'A', 'short');
  const b = mate('pother', 'B', 'catcher');
  const sameIdOther = mate('pdup1', 'C', 'pitcher', { name: '別人' });
  const cases = [
    [a, a],
    [a, a, a],
    [a, b, a],
    [b, a, a],
    [a, sameIdOther],
    [a, b, json(a)],
  ];
  for (const list of cases) {
    assert.equal(codeOf(() => E.step(st, { type: 'chooseTeammates', teammates: list })), 'BAD_ACTION', list.map((x) => x.id).join(','));
    assert.equal(JSON.stringify(st), snap);
  }
  // 別々の選手ならよい。重複を拒んだあとも同じ state から選べる
  const ok = E.step(st, { type: 'chooseTeammates', teammates: [a, b] });
  assert.equal(ok.state.teammates.length, 2);
  assert.equal(ok.state.phase, 'spin');
  // core の join も同じ
  assert.throws(() => T.join([a, a], st.player), (e) => e.code === 'BAD_ACTION');
  // 合計の補助関数は重複の検査をしない（拒むのは step）
  near(E.teammateBonusTotalFor(st.player, [a, a]), 0.12);
});

test('重複：別のプレイでまた同じ選手を連れていくのはよい', () => {
  const a = mate('prepeat', 'A', 'short');
  for (const seed of [1, 2, 3]) {
    const r = E.step(teammatesState(seed, 'first'), { type: 'chooseTeammates', teammates: [a] });
    assert.equal(r.state.teammates[0].id, 'prepeat');
  }
});

test('古い保存データ：つながりに同じ id が並ぶ選手もそのまま読む（捨てない・まとめない）。その選手を1枠で選べる', () => {
  const link = { id: 'pold', name: '昔の先輩', evalRank: 'A', inherited: null };
  const old = mate('pchain', 'A', 'short', { teammates: [link, Object.assign({}, link, { inherited: 'bigStage' }), link] });
  const r = Dopa.save.parse(JSON.stringify({ v: 1, players: [old] }));
  assert.equal(r.ok, true);
  assert.equal(r.dropped, 0);
  deq(r.store.players[0].teammates, old.teammates);
  const j = E.step(teammatesState(7, 'short'), { type: 'chooseTeammates', teammates: [r.store.players[0]] });
  assert.equal(j.state.teammates.length, 1);
});

// ---------------------------------------------------------------------------
// 戻る（back。D-070・D-071）
// ---------------------------------------------------------------------------

function startStates(seed) {
  const s0 = E.newGame({ seed }).state;
  const s1 = E.step(s0, { type: 'chooseMode', mode: 'easy' }).state;
  const s2 = E.step(s1, { type: 'createPlayer', name: 'ドパ太郎', position: 'catcher' }).state;
  return { s0, s1, s2 };
}

test('newGame の setup.prev は null。mode の pending に canBack はない。create・teammates の pending は canBack: true', () => {
  const { s0, s1, s2 } = startStates(10);
  assert.equal(s0.setup.prev, null);
  // M14（T-1401、X3）：抽選の番号 draws と使った引き直しの回数 rerolls（docs/api.md 18.1）
  deq(Object.keys(s0.setup), ['playerId', 'teammateBonus', 'prev', 'draws', 'rerolls']);
  assert.equal('canBack' in s0.pending, false);
  assert.equal(s1.pending.canBack, true);
  assert.equal(s2.pending.canBack, true);
});

test('戻る：create → mode。events は wentBack、state は最初に来たときと JSON で同じ', () => {
  const { s0, s1 } = startStates(11);
  const r = E.step(s1, { type: 'back' });
  deq(r.events, [{ type: 'wentBack', from: 'create', to: 'mode' }]);
  assert.equal(JSON.stringify(r.state), JSON.stringify(s0));
  // 戻ったあと、モードを選び直せる
  const again = E.step(r.state, { type: 'chooseMode', mode: 'veryEasy' });
  assert.equal(again.state.mode, 'veryEasy');
  assert.equal(again.state.phase, 'create');
});

test('戻る：teammates → create → mode。setup.prev は入れ子（最大2段）', () => {
  const { s0, s1, s2 } = startStates(12);
  assert.equal(JSON.stringify(s1.setup.prev), JSON.stringify(s0));
  assert.equal(JSON.stringify(s2.setup.prev), JSON.stringify(s1));
  assert.equal(JSON.stringify(s2.setup.prev.setup.prev), JSON.stringify(s0));
  assert.equal(s2.setup.prev.setup.prev.setup.prev, null);
  const r1 = E.step(s2, { type: 'back' });
  deq(r1.events, [{ type: 'wentBack', from: 'teammates', to: 'create' }]);
  assert.equal(JSON.stringify(r1.state), JSON.stringify(s1));
  const r2 = E.step(r1.state, { type: 'back' });
  deq(r2.events, [{ type: 'wentBack', from: 'create', to: 'mode' }]);
  assert.equal(JSON.stringify(r2.state), JSON.stringify(s0));
});

test('戻る：戻ってから同じ行動を送れば JSON で同じ state（同じ選手）。乱数を引かない', () => {
  for (let seed = 20; seed < 40; seed++) {
    const { s0, s1, s2 } = startStates(seed);
    const back1 = E.step(s2, { type: 'back' }).state;
    assert.equal(JSON.stringify(back1.rng), JSON.stringify(s1.rng));
    const redo = E.step(back1, { type: 'createPlayer', name: 'ドパ太郎', position: 'catcher' });
    assert.equal(JSON.stringify(redo.state), JSON.stringify(s2));
    const back2 = E.step(back1, { type: 'back' }).state;
    const redo2 = E.step(E.step(back2, { type: 'chooseMode', mode: 'easy' }).state, { type: 'createPlayer', name: 'ドパ太郎', position: 'catcher' });
    assert.equal(JSON.stringify(redo2.state), JSON.stringify(s2));
    assert.equal(JSON.stringify(back2), JSON.stringify(s0));
  }
});

test('戻る：名前や守備位置を変えて作り直せる（選手IDは同じ）', () => {
  const { s2 } = startStates(50);
  const back = E.step(s2, { type: 'back' }).state;
  const other = E.step(back, { type: 'createPlayer', name: '別の名前', position: 'pitcher' }).state;
  assert.equal(other.player.name, '別の名前');
  assert.equal(other.player.position, 'pitcher');
  assert.equal(other.player.kind, 'pitcher');
  assert.equal(other.player.id, s2.player.id);
  assert.equal(other.phase, 'teammates');
  assert.equal(other.pending.canBack, true);
  // 1年目まで進められる
  const go = E.step(other, { type: 'chooseTeammates', teammates: [] });
  assert.equal(go.state.phase, 'spin');
});

test('戻る：JSON.parse(JSON.stringify(state)) の写しからも戻れる。入力の state は変えない（凍らせても動く）', () => {
  const { s1, s2 } = startStates(60);
  const copy = JSON.parse(JSON.stringify(s2));
  assert.equal(JSON.stringify(E.step(copy, { type: 'back' }).state), JSON.stringify(s1));
  const frozen = deepFreeze(JSON.parse(JSON.stringify(s2)));
  const snap = JSON.stringify(frozen);
  assert.equal(JSON.stringify(E.step(frozen, { type: 'back' }).state), JSON.stringify(s1));
  assert.equal(JSON.stringify(frozen), snap);
  // 戻った state は入力の setup.prev とは別のもの（書き換えても入力に響かない）
  const r = E.step(s2, { type: 'back' }).state;
  r.player = 'x';
  assert.equal(JSON.stringify(s2.setup.prev), JSON.stringify(s1));
});

test('戻る：sim の apply（その場で進める）でも同じ結果', () => {
  const { s1, s2 } = startStates(61);
  const s = JSON.parse(JSON.stringify(s2));
  const events = Dopa.core.game.apply(s, { type: 'back' });
  deq(events, [{ type: 'wentBack', from: 'teammates', to: 'create' }]);
  assert.equal(JSON.stringify(s), JSON.stringify(s1));
});

test('戻る：mode と、1年目が始まったあとのすべての局面（result まで）で BAD_PHASE。state は変わらない', () => {
  const seenPhases = new Set();
  const policies = ['smart', 'random'];
  for (let i = 0; i < 24; i++) {
    let s = E.newGame({ seed: 7000 + i }).state;
    const opts = { mode: ['normal', 'easy', 'veryEasy'][i % 3], policy: policies[i % 2], teammates: [mate('pm1', 'A', 'short'), mate('pm2', 'C', 'pitcher')] };
    let started = false;
    for (let k = 0; ; k++) {
      if (k > 300) throw new Error('終わらない');
      const canBack = s.phase === 'create' || s.phase === 'teammates';
      if (!canBack) {
        const snap = JSON.stringify(s);
        assert.equal(codeOf(() => E.step(s, { type: 'back' })), 'BAD_PHASE', s.phase);
        assert.equal(JSON.stringify(s), snap);
        seenPhases.add(s.phase);
        assert.ok(!s.pending || !('canBack' in s.pending), 'canBack は create・teammates だけ: ' + s.phase);
      } else {
        assert.equal(s.pending.canBack, true);
      }
      if (started) assert.equal(s.setup.prev, null, 'chooseTeammates のあとは setup.prev が null: ' + s.phase);
      if (s.phase === 'result') break;
      const action = SIM.autoAction(s, opts);
      s = E.step(s, action).state;
      if (action.type === 'chooseTeammates') started = true;
    }
  }
  for (const p of ['mode', 'spin', 'tournament', 'school', 'draft', 'draftChoice', 'result']) assert.ok(seenPhases.has(p), p);
});

test('戻る：canBack があっても戻る先がない state（手で壊したもの）は BAD_PHASE', () => {
  const { s2 } = startStates(70);
  const broken = JSON.parse(JSON.stringify(s2));
  broken.setup.prev = null;
  assert.equal(codeOf(() => E.step(broken, { type: 'back' })), 'BAD_PHASE');
  // canBack のない pending に prev だけあっても戻れない
  const noFlag = JSON.parse(JSON.stringify(s2));
  delete noFlag.pending.canBack;
  assert.equal(codeOf(() => E.step(noFlag, { type: 'back' })), 'BAD_PHASE');
});

test('chooseTeammates のあとに setup.prev が null（重複で拒まれたときは残る）', () => {
  const { s2 } = startStates(80);
  const r = E.step(s2, { type: 'chooseTeammates', teammates: [] });
  assert.equal(r.state.setup.prev, null);
  assert.notEqual(s2.setup.prev, null, '入力は変えない');
  const a = mate('pdup', 'A', 'short');
  assert.equal(codeOf(() => E.step(s2, { type: 'chooseTeammates', teammates: [a, a] })), 'BAD_ACTION');
  assert.equal(E.step(s2, { type: 'back' }).state.phase, 'create');
});

// ---------------------------------------------------------------------------
// 表示の補助（view.teammateMatchLabel・bonusText）
// ---------------------------------------------------------------------------

test('view.teammateMatchLabel：「名前 ×倍率」（倍率の末尾の0は付けない）', () => {
  assert.equal(V.teammateMatchLabel('same'), '同じポジション ×1.5');
  assert.equal(V.teammateMatchLabel('otherField'), '守備位置が違う ×0.75');
  assert.equal(V.teammateMatchLabel('cross'), '投手と野手 ×0.5');
  const cfg = Dopa.createConfig({ teammates: { positionMatch: { same: { mult: 2, label: '同じ' } } } });
  assert.equal(V.teammateMatchLabel('same', cfg), '同じ ×2');
  assert.equal(V.teammateMatchLabel('unknown'), 'unknown');
});

test('view.bonusText：百分率を小数2桁で四捨五入し、末尾の0と小数点を省く（docs/api.md 10節の例）', () => {
  const cases = [
    [0.045, '+4.5%'],
    [0.0075, '+0.75%'],
    [0.09, '+9%'],
    [0.13499999999999998, '+13.5%'],
    [0, '+0%'],
    [0.15, '+15%'],
    [0.06, '+6%'],
    [0.03 * 0.75, '+2.25%'],
    [0.07 * 1.5, '+10.5%'],
    [0.01 * 0.5, '+0.5%'],
    [0.12345, '+12.35%'],
  ];
  for (const [x, text] of cases) assert.equal(V.bonusText(x), text, String(x));
  // 相性のあとのボーナスの全組が2桁で表せる（ランクの値 × 倍率、頼れる先輩込み）
  const add = C.abilities.rare.reliableSenior.teammateBonusAdd;
  for (const base of Object.values(C.teammates.bonusByRank)) {
    for (const b of [base, base + add]) {
      for (const { mult } of Object.values(C.teammates.positionMatch)) {
        const t = V.bonusText(b * mult);
        assert.match(t, /^\+\d+(\.\d{1,2})?%$/);
        near(Number(t.slice(1, -1)) / 100, b * mult, t);
      }
    }
  }
});
